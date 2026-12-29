"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { StageBadge } from "@/components/table/StageBadge";
import { ApiError } from "@/lib/api";
import { formatRate, formatScore, MINUS } from "@/lib/format";
import { clearHandoff, MAX_PAGES, pagesReceived, removePlays, useHandoff } from "@/lib/import-handoff";
import type { ReadPlay } from "@/lib/import-bookmarklet";
import { fetchMySkill, skillKeys } from "@/lib/rating";
import { buildImportRatingSheet, type ImportSheetData } from "@/lib/rating-sheet";
import type { SkillResponse } from "@/lib/api-types";
import {
  chartRequestOf,
  commitRecentPlays,
  describePlayChart,
  isExcludedReason,
  playKey,
  playStage,
  previewRecentPlays,
  SKIP_REASON_LABELS,
  type ImportPlayResult,
} from "@/lib/record-import";
import { ImportRatingSheet } from "@/components/import/ImportRatingSheet";
import { ImportSnapshotPrompt } from "@/components/import/ImportSnapshotPrompt";
import { SeasonImportResult } from "@/components/season/SeasonChangeRows";
import { PhotoEntryLink } from "@/components/recognize/PhotoEntryLink";
import { AFFECTED_QUERY_KEYS } from "@/lib/records";
import { fetchNextSeasonRating, nextSeasonKeys, type NextSeasonRatingResponse } from "@/lib/next-season";
import { seasonListChange, type SeasonListChange } from "@/lib/season-change";
import { useSeasonMode } from "@/lib/season-mode";
import { useTranslations } from "next-intl";
import type { Translator } from "@/i18n/translator";

/**
 * 제외된 곡의 "곡 추가 건의" 링크. 곡명에 더해 플레이한 파트·난이도(gf_mst 등)를 같이 넘겨,
 * 관리자가 건의에서 바로 해당 채보로 등록 창을 열 수 있게 한다. 모르는 난이도 클래스면 곡명만 넘긴다.
 */
function requestSongHref(play: { title: string; difficultyClass: string }): string {
  const base = `/suggestions?category=SONG_REQUEST&title=${encodeURIComponent(play.title.slice(0, 100))}`;
  const chart = chartRequestOf(play.difficultyClass);
  return chart ? `${base}&part=${chart.part}&difficulty=${chart.difficulty}` : base;
}

function messageOf(error: unknown, t: Translator): string {
  return error instanceof ApiError ? error.message : t("Common.actionFailed");
}

function PlayRow({
  play,
  result,
  checked,
  onToggle,
}: {
  play: ReadPlay;
  result: ImportPlayResult;
  checked: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations();
  const excluded = isExcludedReason(result.reason);
  const chart = describePlayChart(play.difficultyClass);
  let note: string;
  if (result.saved) {
    note = result.previousBestRate === null ? t("Import.noteFirst") : t("Import.noteNew", { before: formatRate(result.previousBestRate), after: formatRate(play.rate / 100) });
  } else if (result.reason) {
    const label = t(SKIP_REASON_LABELS[result.reason]);
    // 지원하지 않는 난이도는 공식 페이지의 난이도 클래스(예: dm_ext)를 함께 보여 준다(새 난이도를 확인해 추가하기 위함)
    note = result.reason === "UNKNOWN_DIFFICULTY"
      ? t("Import.skippedUnknown", { label, cls: play.difficultyClass.slice(0, 40) })
      : excluded
        ? t("Import.excluded", { label })
        : result.previousBestRate !== null && result.reason === "LOWER_THAN_BEST"
          ? t("Import.skippedLower", { rate: formatRate(result.previousBestRate) })
          : t("Import.skipped", { label });
  } else {
    note = "";
  }
  return (
    <li className={`flex items-center gap-3 border-t border-line py-3 ${result.saved ? "" : "opacity-75"}`}>
      <input
        type="checkbox"
        checked={result.saved && checked}
        disabled={!result.saved}
        onChange={onToggle}
        aria-label={result.saved ? t("Import.ariaSave", { title: play.title }) : t("Import.ariaNoSave", { title: play.title })}
        className="size-5 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-fg">{play.title}</div>
        {chart && <div className="mt-0.5 text-xs text-fg-sub">{chart}</div>}
        <div className={`mt-0.5 text-xs ${excluded ? "text-weak-text" : result.saved ? "text-fg" : "text-fg-sub"}`}>{note}</div>
        {excluded && (
          <Link href={requestSongHref(play)} className="mt-0.5 inline-flex min-h-8 items-center text-xs underline">
            {t("Songs.requestSong")}
          </Link>
        )}
      </div>
      <div className="shrink-0 text-right">
        {result.saved && <StageBadge stage={playStage(play)} />}
        <div className="mt-0.5 font-num text-sm text-fg-sub">{formatRate(play.rate / 100)}</div>
      </div>
    </li>
  );
}

export interface DoneInfo {
  saved: number;
  before: number | null;
  after: number | null;
  /**
   * 저장 직후 띄울 레이팅 변화 결과 시트의 값(D120). 시트를 띄울 조건이 아니거나 값을 못 만들면 null이다.
   * "완료" 상태는 부모(ImportHandoff)가 들고 있어서 모달이 다시 그려져도 값이 남는다. 그래서 시트를 닫으면 이 값을 null로 바꿔 부모에 되돌려,
   * 한 번만 뜨게 한다(이미 본 뒤에는 다시 그려져도 뜨지 않는다).
   */
  sheet?: ImportSheetData | null;
  /** 다음 시즌 모드(D133)에서 저장했을 때의 앞뒤 비교. 받지 못했으면 null */
  season?: SeasonListChange | null;
}

export function ratingLine(done: DoneInfo, t: Translator): string | null {
  if (done.before === null || done.after === null) return null;
  const diff = Math.round((done.after - done.before) * 100) / 100;
  if (diff === 0) return t("Record.ratingSame");
  return t("Record.ratingChange", { sign: diff > 0 ? "+" : MINUS, change: formatScore(Math.abs(diff)), before: formatScore(done.before), after: formatScore(done.after) });
}

/**
 * 받은 플레이를 확인하고 고른 것만 저장하는 본문(D40). 모달 안에서 쓴다.
 * 저장이 끝나면 보관소의 pending이 비므로, "완료" 상태(done)는 모달(부모)이 들고 있다가 결과 화면을 계속 보여 준다.
 */
export function ImportProcessor({ userId, done, onDone, onClose }: { userId: number; done: DoneInfo | null; onDone: (info: DoneInfo) => void; onClose: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const seasonOn = useSeasonMode();
  const handoff = useHandoff();
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const pending = handoff.pending;
  const pendingKeys = pending.map(playKey).join("\n");

  const preview = useQuery({
    queryKey: ["import-preview", userId, pendingKeys],
    queryFn: () => previewRecentPlays(pending),
    enabled: pending.length > 0,
    staleTime: 0,
    gcTime: 0,
  });

  const commit = useMutation({
    mutationFn: async (selected: ReadPlay[]) => {
      // 레이팅 변화는 저장 전후의 레이팅(SkillResponse 전체)으로 보여 준다(조회에 실패해도 저장 결과는 그대로 보여 준다).
      // staleTime 0이라 캐시가 아니라 서버에서 새로 받은 값이고, 저장 전 값은 commit 호출 전에 받는다
      // 다음 시즌 모드(D133)에서는 지금 시즌 점수를 쓰지 않으므로 받지 않는다
      const read = (): Promise<SkillResponse | null> =>
        seasonOn ? Promise.resolve(null) : queryClient.fetchQuery({ queryKey: skillKeys.me(userId), queryFn: ({ signal }) => fetchMySkill(signal), staleTime: 0 }).then((s) => s, () => null);
      const readSeason = (): Promise<NextSeasonRatingResponse | null> =>
        seasonOn
          ? queryClient.fetchQuery({ queryKey: nextSeasonKeys.preview(userId), queryFn: ({ signal }) => fetchNextSeasonRating(signal), staleTime: 0 }).then((s) => s, () => null)
          : Promise.resolve(null);
      const [beforeSkill, beforeSeason] = await Promise.all([read(), readSeason()]);
      const result = await commitRecentPlays(selected);
      await Promise.all(AFFECTED_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey: [...queryKey] })));
      const afterSkill = result.saved > 0 ? await read() : beforeSkill;
      const afterSeason = result.saved > 0 ? await readSeason() : null;
      const season = beforeSeason && afterSeason ? seasonListChange(beforeSeason, afterSeason) : null;
      // 시트 계산에서 예외가 나도 저장은 이미 끝났으므로 결과 화면은 그대로 보여 준다(시트만 생략)
      let sheet: ImportSheetData | null = null;
      try {
        sheet = buildImportRatingSheet({ before: beforeSkill, after: afterSkill, savedCount: result.saved });
      } catch {
        sheet = null;
      }
      return { saved: result.saved, before: beforeSkill?.totalScore ?? null, after: afterSkill?.totalScore ?? null, sheet, season };
    },
    onSuccess: (info) => {
      onDone(info);
      removePlays(pending);
      setUnchecked(new Set());
    },
  });

  const results = preview.data?.results;
  const byIndex = new Map<number, ImportPlayResult>((results ?? []).map((r) => [r.index, r]));
  const selectable = pending.filter((_, i) => byIndex.get(i)?.saved);
  const selected = selectable.filter((p) => !unchecked.has(playKey(p)));
  const skippedCount = (results ?? []).filter((r) => !r.saved && !isExcludedReason(r.reason)).length;
  const excludedCount = (results ?? []).filter((r) => isExcludedReason(r.reason)).length;
  const donePages = pagesReceived(handoff);

  function toggle(key: string) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (pending.length === 0) {
    const line = done && !seasonOn ? ratingLine(done, t) : null;
    return (
      <div className="flex flex-col gap-3">
        <h2 id="import-handoff-title" className="text-lg font-extrabold">
          {done ? (done.saved > 0 ? t("Import.doneSaved", { count: done.saved }) : t("Import.doneNone")) : t("Import.nonePending")}
        </h2>
        {line && (
          <p role="status" className="text-sm text-fg-sub">
            {line}
          </p>
        )}
        {done && done.saved > 0 ? seasonOn ? <SeasonImportResult change={done.season ?? null} /> : <ImportSnapshotPrompt userId={userId} /> : null}
        {/* 가져오기는 최근 20곡만 읽으므로, 놓친 곡을 사진으로 넣는 길을 같이 보여 준다(D55, 쓸 수 있는 사람에게만) */}
        {done ? <PhotoEntryLink onNavigate={onClose} /> : null}
        <div className="flex gap-2">
          <Link href="/me" onClick={onClose} className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-ctl text-sm font-medium text-fg">
            {t("Import.viewRecords")}
          </Link>
          <Link href="/me?tab=rating" onClick={onClose} className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-chip-on-bg text-sm font-bold text-chip-on-fg">
            {t("Record.viewRating")}
          </Link>
        </div>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-ctl text-sm font-medium text-fg-sub hover:text-fg">
          {t("Common.close")}
        </button>
        {/* 레이팅 변화 결과 시트(D120): 완료 화면 위에 겹쳐 열린다. 닫으면 done.sheet를 비워 한 번만 뜨고, 완료 화면(위 내용)이 그대로 남는다 */}
        {done?.sheet && !seasonOn ? (
          <ImportRatingSheet
            data={done.sheet}
            onClose={() => onDone({ ...done, sheet: null })}
            onViewRating={onClose}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="import-handoff-title" className="text-lg font-extrabold">
          {t("Import.receivedHeading", { count: pending.length })}
        </h2>
        <span className="text-xs text-fg-sub">
          {t("Import.pagesRead", { done: donePages, max: MAX_PAGES })}
        </span>
      </div>
      <p className="break-keep text-xs leading-relaxed text-fg-sub">{t("Import.notSavedYet")}</p>
      {preview.isPending && <p className="text-sm text-fg-sub">{t("Import.checking")}</p>}
      {preview.isError && (
        <p role="alert" className="text-sm text-danger">
          {messageOf(preview.error, t)}
        </p>
      )}
      {results && (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-ctl px-2.5 py-1 font-bold text-fg">{t("Import.willSave", { count: selected.length })}</span>
            <span className="rounded-full border border-ctl px-2.5 py-1 text-fg-sub">{t("Import.skippedChip", { count: skippedCount })}</span>
            {excludedCount > 0 && <span className="rounded-full border border-weak-line px-2.5 py-1 text-weak-text">{t("Import.excludedChip", { count: excludedCount })}</span>}
          </div>
          {/* 20곡까지 올 수 있어서 목록만 스크롤한다(버튼은 항상 보인다) */}
          <ul className="max-h-[45vh] overflow-y-auto">
            {pending.map((play, i) => {
              const result = byIndex.get(i);
              return result ? <PlayRow key={playKey(play)} play={play} result={result} checked={!unchecked.has(playKey(play))} onToggle={() => toggle(playKey(play))} /> : null;
            })}
          </ul>
        </>
      )}
      {commit.isError && (
        <p role="alert" className="text-sm text-danger">
          {messageOf(commit.error, t)}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            clearHandoff();
            onClose();
          }}
          disabled={commit.isPending}
          className="min-h-12 rounded-xl border border-ctl px-4 text-sm font-medium text-fg disabled:opacity-60"
        >
          {t("Common.cancel")}
        </button>
        <button
          type="button"
          onClick={() => commit.mutate(selected)}
          disabled={commit.isPending || !results || selected.length === 0}
          className="min-h-12 flex-1 rounded-xl bg-chip-on-bg text-[15px] font-bold text-chip-on-fg disabled:opacity-60"
        >
          {commit.isPending ? t("Import.savingNow") : t("Import.saveN", { count: selected.length })}
        </button>
      </div>
    </div>
  );
}
