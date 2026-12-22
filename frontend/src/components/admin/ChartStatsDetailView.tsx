"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { BACK_BUTTON_CLASS, BackArrow } from "@/components/BackArrow";
import { Pager } from "@/components/Pager";
import { BandChips, BandsCard } from "@/components/admin/ChartStatsBands";
import { Histogram, RangeBar, RangeLegend, SmallBins } from "@/components/admin/ChartStatsDetailParts";
import { ChartStatsHelpSheet } from "@/components/admin/ChartStatsHelpSheet";
import { ListState, StatCell, TableHead } from "@/components/admin/ChartStatsParts";
import { Segment, TierChip } from "@/components/rivals/Segment";
import { ChartBadge } from "@/components/table/Badges";
import { patternLabel } from "@/lib/chart-labels";
import {
  bestRateText,
  chartStatsKeys,
  fetchChartBands,
  fetchChartDetail,
  fetchChartPlayers,
  PLAYER_SORTS,
  tierText,
  type BandKey,
  type ChartStatsDetail,
  type DeviationBasis,
  type PlayerSort,
  type RateBinKey,
  type StatsChart,
} from "@/lib/chart-stats";
import { binText, levelPeersTexts, rateNumberText } from "@/lib/chart-stats-detail";
import { LIST_BASES, listDeviationText, listSeText } from "@/lib/chart-stats-list";
import { formatPlayedDate, formatScore } from "@/lib/format";
import { HIT_ROW } from "@/lib/hit-area";
import { fetchTierHistory } from "@/lib/tier-history";
import { useScrollTopOnChange } from "@/lib/use-scroll-top";

const PLAYER_COLUMNS = "lg:grid-cols-[minmax(0,1fr)_120px_104px_104px_88px_112px]";

/**
 * 곡 하나의 상세 (D77·D123, ROOT·ADMIN, 시안 ③④⑥): 헤더 → 신뢰 줄(n·비교 채보·±SE) → 평균/중앙값/편차 → 범위 막대 → 히스토그램 → 비교 기준·자세히 →
 * 입구 카드(플레이어 목록·변경 이력·서열표 수정). 기준 난이도가 없는 곡(미정, 시안 ④)은 편차 대신 같은 레벨 서열표 확정 채보의 사실 정보를 보인다.
 * 닉네임을 누르면 그 유저의 기존 공개 상세(/players/{id})로 간다(새 상세 화면을 만들지 않는다). 목록의 닉네임·티어·총점은 유저 목록(D26)에서 이미 보이는 값이다.
 * 판정은 하지 않는다. 숫자와 모양만 있고, 서버는 개별 유저 값을 구간 개수 말고는 주지 않는다.
 *
 * basis(비교 기준)는 주소 쿼리가 저장소다: 위(페이지)가 읽어 내려 주고, 바꾸면 onBasisChange로 올려 주소를 바꾼다.
 * `embedded`(PC 목록+상세 나란히, 시안 ⑧, D125)는 같은 내용을 목록 오른쪽 칸에 넣는 모양이다: 뒤로 가기 링크 대신 헤더 오른쪽에 `서열표에서 수정` 버튼을 두고(입구 카드의 같은 줄은 뺀다),
 * 좁은 칸이라 플레이어 목록은 표 대신 모바일의 쌓는 모양(stacked)을 쓴다. 보이는 정보는 모바일과 같다.
 * band(플레이어 구간, D124)도 같다(onBandChange). 요약 카드 `플레이어 구간별`은 곡 전체 기준 한 번만 읽고(구간을 골라도 같은 값), 구간 칩은 목록과 산점도의 강조만 바꾼다.
 */
export function ChartStatsDetailView({
  viewerId,
  chartId,
  basis = "all",
  onBasisChange,
  band = null,
  onBandChange,
  embedded = false,
}: {
  viewerId: number;
  chartId: number;
  basis?: DeviationBasis;
  onBasisChange?: (next: DeviationBasis) => void;
  band?: BandKey | null;
  onBandChange?: (next: BandKey | null) => void;
  /** PC 오른쪽 칸에 넣는 모양(뒤로 가기 링크 없음, 헤더에 수정 버튼) */
  embedded?: boolean;
}) {
  const t = useTranslations("ChartStats");
  const detail = useQuery({
    queryKey: chartStatsKeys.detail(viewerId, chartId, basis),
    queryFn: ({ signal }) => fetchChartDetail(chartId, basis, signal),
    placeholderData: keepPreviousData,
  });
  const data = detail.data;
  // 구간 요약은 기존 /detail과 따로 부른다(곡 전체 기준 한 번뿐, 구간을 골라도 다시 부르지 않는다). 못 받아도 나머지 화면은 그대로 쓴다.
  const bands = useQuery({
    queryKey: chartStatsKeys.bands(viewerId, chartId),
    queryFn: ({ signal }) => fetchChartBands(chartId, signal),
  });
  // 구간 선택은 히스토그램과 아래 목록이 같이 쓴다. 곡이 바뀌면(주소) 화면이 새로 만들어지므로 따로 비우지 않는다.
  const [bin, setBin] = useState<RateBinKey | null>(null);
  const [playersOpen, setPlayersOpen] = useState(false);
  // 구간(band)은 주소 쿼리가 저장소다. 주소를 바꾸는 쪽(onBandChange)이 없으면(단독으로 쓸 때) 화면이 들고 있는다.
  const [localBand, setLocalBand] = useState<BandKey | null>(null);
  const bandValue = onBandChange ? band : localBand;
  const changeBand = (next: BandKey | null) => {
    if (onBandChange) {
      onBandChange(next);
    } else {
      setLocalBand(next);
    }
    if (next !== null) {
      setPlayersOpen(true);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {embedded ? null : (
          <Link href="/admin/chart-stats" aria-label={t("detailBackAria")} title={t("detailBackAria")} className={BACK_BUTTON_CLASS}>
            <BackArrow />
          </Link>
        )}
        {data ? <Header data={data} embedded={embedded} /> : embedded ? null : <h1 className="text-xl font-semibold text-fg">{t("title")}</h1>}
      </div>

      <ListState
        pending={detail.isPending}
        error={detail.isError}
        onRetry={() => void detail.refetch()}
        retrying={detail.isFetching}
        empty={false}
        emptyText=""
      >
        {data ? (
          <>
            <SummaryCard
              data={data}
              basis={basis}
              onBasisChange={onBasisChange}
              bin={bin}
              onBin={(next) => {
                setBin(next);
                if (next !== null) {
                  setPlayersOpen(true);
                }
              }}
            />
            {bands.data && bands.data.players > 0 ? <BandsCard data={bands.data} selected={bandValue} minPlayers={data.meta.minPlayers} /> : null}
            <Entrances
              viewerId={viewerId}
              data={data}
              bin={bin}
              band={bandValue}
              bandPlayers={bands.data ? bands.data.bands.find((row) => row.band === bandValue)?.players ?? null : null}
              onBand={changeBand}
              embedded={embedded}
              playersOpen={playersOpen}
              onTogglePlayers={() => setPlayersOpen((open) => !open)}
            />
            {playersOpen ? <PlayersSection key={`${bin ?? "all"}-${bandValue ?? "all"}`} viewerId={viewerId} chartId={chartId} bin={bin} band={bandValue} stacked={embedded} /> : null}
          </>
        ) : null}
      </ListState>
    </div>
  );
}

/** 서열표에서 이 채보를 고치는(정하는) 곳: 곡 상세의 서열표 편집 화면. 입구 카드와 PC 헤더 버튼이 같이 쓴다. */
function editHrefOf(chart: StatsChart): string {
  return `/songs/${chart.songId}?chart=${chart.songDifficultyId}`;
}

/** 곡명 + 파트·난이도 칩 + 속성 태그(없으면 미정 태그) + 기준 난이도(미정이면 없음). PC(embedded)는 오른쪽에 `서열표에서 수정` 버튼(시안 ⑧). */
function Header({ data, embedded }: { data: ChartStatsDetail; embedded: boolean }) {
  const t = useTranslations("ChartStats");
  const root = useTranslations();
  const chart = data.chart;
  const Title = embedded ? "h2" : "h1";
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <Title className="break-keep text-base font-semibold text-fg">{chart.title}</Title>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-dim">
          <ChartBadge part={chart.part} difficulty={chart.difficulty} level={chart.level} />
          {chart.tier === null ? (
            <span className="rounded-[5px] border border-line px-1.5 text-[11px]">{t("undecided")}</span>
          ) : (
            <>
              {data.pattern ? <span className="rounded-[5px] border border-line px-1.5 text-[11px]">{patternLabel(data.pattern, root)}</span> : null}
              <span className="font-num">{t("rowTier", { tier: tierText(chart.tier) ?? "" })}</span>
            </>
          )}
        </div>
      </div>
      {embedded ? (
        <Link
          href={editHrefOf(chart)}
          className="flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-lg border border-fg px-2.5 text-xs text-fg hover:bg-table-head"
        >
          {chart.tier === null ? t("decideInTable") : t("editInTable")}
        </Link>
      ) : null}
    </div>
  );
}

/** 신뢰 줄·3칸·범위 막대·히스토그램·비교 기준·자세히를 한 카드에 담는다(시안 ③④⑥의 `sum` 카드). */
function SummaryCard({
  data,
  basis,
  onBasisChange,
  bin,
  onBin,
}: {
  data: ChartStatsDetail;
  basis: DeviationBasis;
  onBasisChange?: (next: DeviationBasis) => void;
  bin: RateBinKey | null;
  onBin: (next: RateBinKey | null) => void;
}) {
  const t = useTranslations("ChartStats");
  const helpId = useId();
  const detailsId = useId();
  const [helpOpen, setHelpOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const undecided = data.chart.tier === null;
  const low = data.lowSample;
  const se = listSeText(data.songSe);
  const showRange = !undecided && data.players >= 3;
  const binCount = bin !== null && data.bins ? data.bins[bin] : null;

  return (
    <section aria-label={t("summaryTitle")} className="rounded-xl border border-line bg-card p-3">
      <p className="mb-2 flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-fg-dim">
        <span>
          {t("trustN")} <b className="font-num font-semibold text-fg">{data.players}</b>
        </span>
        {!undecided ? (
          <span>
            {t("trustCompare")} <b className="font-num font-semibold text-fg">{data.compareCharts}</b>
          </span>
        ) : null}
        {se ? (
          <span>
            {t("trustSe")}
            <b className="font-num font-semibold text-fg">{se.replace("±", "")}</b>
          </span>
        ) : null}
      </p>

      <dl className="mb-3 grid grid-cols-3 gap-2">
        <Kv label={t("colAvg")} value={data.avgRate === null ? t("insufficient") : rateNumberText(data.avgRate)} low={low || data.avgRate === null} />
        <Kv label={t("median")} value={data.medianRate === null ? t("insufficient") : rateNumberText(data.medianRate)} low={low || data.medianRate === null} />
        {undecided ? (
          <Kv label={t("colRecords")} value={t("recordsValue", { n: data.records })} low={false} />
        ) : (
          <Kv label={t("colDeviation")} value={listDeviationText(data.deviation)} low={low || data.deviation === null} />
        )}
      </dl>

      {showRange ? (
        <>
          <RangeBar detail={data} />
          <RangeLegend detail={data} helpOpen={helpOpen} onToggleHelp={() => setHelpOpen((open) => !open)} helpId={helpId} />
        </>
      ) : null}
      {helpOpen ? (
        <div className="mb-2.5">
          <ChartStatsHelpSheet id={helpId} onClose={() => setHelpOpen(false)} meta={data.meta} focus="box" />
        </div>
      ) : null}

      {data.bins === null ? (
        <p className="my-2 rounded-lg border border-dashed border-line p-2 text-xs text-fg-dim">{t("binsInsufficient")}</p>
      ) : data.players < 5 ? (
        <SmallBins bins={data.bins} />
      ) : (
        <Histogram
          bins={data.bins}
          selected={bin}
          onSelect={onBin}
          compact={undecided}
          note={undecided ? undefined : binCount === null ? t("histNote") : t("histNoteSelected", { n: binCount })}
        />
      )}

      {!undecided ? (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs text-fg-dim">
          <label className="flex items-center gap-1">
            <span>{t("basisPrefix")}</span>
            <span className="relative">
              <select
                aria-label={t("basisSelectAria")}
                value={basis}
                onChange={(event) => onBasisChange?.(LIST_BASES.find((value) => value === event.target.value) ?? "all")}
                className="min-h-8 appearance-none bg-transparent pr-4 text-xs text-fg"
              >
                <option value="all">{t("basisAll")}</option>
                <option value="pattern">{t("basisPattern")}</option>
                <option value="part">{t("basisPart")}</option>
              </select>
              <span aria-hidden="true" className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2">
                ▾
              </span>
            </span>
          </label>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={detailsId}
            onClick={() => setMoreOpen((open) => !open)}
            className="relative min-h-8 text-xs text-fg-dim after:absolute after:-inset-2 after:content-['']"
          >
            <span aria-hidden="true">{moreOpen ? "▾" : "▸"} </span>
            {t("detailMore")}
          </button>
        </div>
      ) : null}
      {!undecided && moreOpen ? (
        <dl id={detailsId} data-testid="detail-se" className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-2">
          <Kv label={t("detailSongSe")} value={listSeText(data.songSe) ?? "–"} low={data.songSe === null} small />
          <Kv label={t("detailFolderSe")} value={listSeText(data.folderSe) ?? "–"} low={data.folderSe === null} small />
          <Kv label={t("detailDeviationSe")} value={listSeText(data.deviationSe) ?? "–"} low={data.deviationSe === null} small />
        </dl>
      ) : null}
    </section>
  );
}

function Kv({ label, value, low, small = false }: { label: string; value: string; low: boolean; small?: boolean }) {
  return (
    <div className="text-[11px] text-fg-dim">
      <dt>{label}</dt>
      <dd className={`font-num tabular-nums ${small ? "text-sm" : "text-[17px]"} ${low ? "font-medium text-fg-dim" : "font-bold text-fg"}`}>{value}</dd>
    </div>
  );
}

/**
 * 입구 카드(시안 ③): `플레이어 N명 (구간)` / `변경 이력 · 마지막 MM-DD` / `서열표에서 수정`.
 * 미정 곡(시안 ④)은 위에 같은 레벨 확정 채보 카드가 오고 마지막 줄이 `서열표에서 정하기`다. (시안 ④에는 플레이어 입구가 없지만 구간 선택이 아래 목록을 부르므로 같이 둔다.)
 */
function Entrances({
  viewerId,
  data,
  bin,
  band,
  bandPlayers,
  onBand,
  embedded,
  playersOpen,
  onTogglePlayers,
}: {
  viewerId: number;
  data: ChartStatsDetail;
  bin: RateBinKey | null;
  band: BandKey | null;
  /** 고른 구간의 플레이어 수(서버 요약의 값, 아직 모르면 null) */
  bandPlayers: number | null;
  onBand: (next: BandKey | null) => void;
  /** PC 오른쪽 칸: `서열표에서 수정`은 헤더 버튼이 맡으므로 입구 카드에서 뺀다 */
  embedded: boolean;
  playersOpen: boolean;
  onTogglePlayers: () => void;
}) {
  const t = useTranslations("ChartStats");
  const undecided = data.chart.tier === null;
  const chart = data.chart;
  // 변경 이력(D45)은 곡 단위 공개 읽기라 이 채보의 줄만 골라 가장 최근 날짜를 쓴다. 이력을 못 받아도 나머지는 그대로 쓴다.
  const history = useQuery({
    queryKey: chartStatsKeys.tierHistory(viewerId, chart.songId),
    queryFn: ({ signal }) => fetchTierHistory(chart.songId, 0, signal),
  });
  const last = history.data?.content.find((row) => row.songDifficultyId === chart.songDifficultyId)?.changedAt;
  const lastDate = last ? formatPlayedDate(last).slice(5) : null;
  // 입구의 인원: 구간 하나만 골랐으면 그 구간의 수(서버가 준 값을 그대로 쓴다). 달성률 구간과 플레이어 구간을 같이 고르면 교집합 인원을 따로 계산하지 않으므로 인원 없이 조건만 쓴다.
  const bothFilters = bin !== null && band !== null;
  const playersCount = band !== null ? bandPlayers : bin !== null && data.bins ? data.bins[bin] : data.players;
  const filterText = [bin !== null ? binText(bin) : null, band !== null ? bandName(t, band) : null].filter((part) => part !== null);
  const editHref = editHrefOf(chart);

  return (
    <>
      {undecided ? <LevelPeersCard data={data} /> : null}
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <button
          type="button"
          aria-expanded={playersOpen}
          onClick={onTogglePlayers}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[13px] text-fg"
        >
          <span>
            <b>{bothFilters || playersCount === null ? t("playersEntryNoCount") : t("playersEntry", { n: playersCount })}</b>
            {filterText.length > 0 ? ` ${t("playersEntryBin", { bin: filterText.join(" · ") })}` : ""}
          </span>
          <span className="text-fg-dim">{playersOpen ? t("entryClose") : t("entryOpen")}</span>
        </button>
        <BandChips value={band} onChange={onBand} />
        <EntryLink href={editHref} border label={history.isSuccess ? (lastDate ? t("historyEntry", { date: lastDate }) : t("historyNone")) : t("historyLoading")} dim />
        {embedded ? null : <EntryLink href={editHref} border label={undecided ? t("decideInTable") : t("editInTable")} strong />}
      </div>
    </>
  );
}

function EntryLink({ href, label, border, dim = false, strong = false }: { href: string; label: ReactNode; border?: boolean; dim?: boolean; strong?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex min-h-11 items-center justify-between gap-2 px-3 py-2.5 text-[13px] ${border ? "border-t border-row-line" : ""} ${strong ? "font-bold text-fg" : "text-fg"} hover:bg-table-head`}
    >
      <span>{label}</span>
      <span aria-hidden="true" className={dim ? "text-fg-dim" : "text-fg"}>
        ›
      </span>
    </Link>
  );
}

/** 미정 곡(시안 ④): 같은 레벨 값을 가진 서열표 확정 채보의 기준 난이도 최소·중앙·최대. 사실 정보뿐이고 이 곡의 기준 난이도를 추천하지 않는다. */
function LevelPeersCard({ data }: { data: ChartStatsDetail }) {
  const t = useTranslations("ChartStats");
  const level = data.chart.level.toFixed(2);
  const peers = data.levelPeers;
  if (peers === null) {
    return (
      <section aria-label={t("levelPeersAria")} className="rounded-xl border border-line bg-card p-3 text-xs text-fg-dim">
        {t("levelPeersFew", { level, min: data.meta.minFolderCharts })}
      </section>
    );
  }
  const texts = levelPeersTexts(peers);
  return (
    <section aria-label={t("levelPeersAria")} className="rounded-xl border border-line bg-card p-3">
      <p className="text-xs text-fg-dim">{t("levelPeersTitle", { level, n: peers.count })}</p>
      <dl className="my-2 flex justify-between text-center">
        <Peer label={t("levelMin")} value={texts.min} />
        <Peer label={t("levelMedian")} value={texts.median} />
        <Peer label={t("levelMax")} value={texts.max} />
      </dl>
      <p className="text-[11px] text-fg-dim">{t("levelPeersFact")}</p>
    </section>
  );
}

function Peer({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex-1 text-[11px] text-fg-dim">
      <dt>{label}</dt>
      <dd className="font-num text-base font-bold tabular-nums text-fg">{value}</dd>
    </div>
  );
}

function PlayersSection({
  viewerId,
  chartId,
  bin,
  band,
  stacked,
}: {
  viewerId: number;
  chartId: number;
  bin: RateBinKey | null;
  band: BandKey | null;
  /** 좁은 칸(PC 오른쪽 상세): 표 머리·열 맞춤 없이 모바일처럼 쌓는다 */
  stacked: boolean;
}) {
  const t = useTranslations("ChartStats");
  const [sort, setSort] = useState<PlayerSort>("rate");
  const [page, setPage] = useState(0);
  useScrollTopOnChange(page);
  const query = useQuery({
    queryKey: chartStatsKeys.players(viewerId, chartId, sort, page, bin, band),
    queryFn: ({ signal }) => fetchChartPlayers(chartId, sort, page, signal, bin, band),
    placeholderData: keepPreviousData,
  });
  const sortText: Record<PlayerSort, string> = { rate: t("sortRate"), score: t("sortScore"), plays: t("sortPlays") };
  const rows = query.data?.content ?? [];

  return (
    <section aria-label={t("playersTitle")} className="flex flex-col gap-3">
      <h2 className="text-sm font-bold text-fg">{bin === null && band === null ? t("playersTitle") : t("playersTitleBin", { bin: [bin !== null ? binText(bin) : null, band !== null ? bandName(t, band) : null].filter((part) => part !== null).join(" · ") })}</h2>
      <Segment
        label={t("sortAria")}
        items={PLAYER_SORTS.map((value) => ({ value, text: sortText[value] }))}
        value={sort}
        onChange={(next) => {
          setSort(next);
          setPage(0);
        }}
      />
      <ListState
        pending={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        empty={query.isSuccess && rows.length === 0}
        emptyText={t("playersEmpty")}
      >
        <div className="overflow-hidden rounded-2xl border border-line bg-card">
          {stacked ? null : <TableHead columns={PLAYER_COLUMNS} labels={["", "", t("colBest"), t("colScore"), t("colPlays"), t("colLast")]} />}
          <ul aria-label={t("playersTitle")} className="divide-y divide-row-line">
            {rows.map((row) => (
              <li key={row.userId} className={`flex flex-col gap-1.5 px-4 py-3 ${stacked ? "" : `lg:grid lg:items-center lg:gap-3 ${PLAYER_COLUMNS}`}`}>
                <Link
                  href={`/players/${row.userId}`}
                  aria-label={t("openPlayerAria", { nickname: row.nickname })}
                  className={`${HIT_ROW} block text-sm font-bold text-fg hover:underline`}
                >
                  <span className="block truncate">{row.nickname}</span>
                </Link>
                <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 ${stacked ? "" : "lg:contents"}`}>
                  <span>{row.tier ? <TierChip tier={row.tier} /> : <span className="text-fg-dim">–</span>}</span>
                  <StatCell label={t("colBest")} stacked={stacked}>{bestRateText(row.bestRate)}</StatCell>
                  <StatCell label={t("colScore")} stacked={stacked}>{formatScore(row.totalScore)}</StatCell>
                  <StatCell label={t("colPlays")} stacked={stacked}>{t("recordsValue", { n: row.playCount })}</StatCell>
                  <StatCell label={t("colLast")} stacked={stacked}>{formatPlayedDate(row.lastPlayedAt)}</StatCell>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <Pager page={query.data?.page ?? 0} totalPages={query.data?.totalPages ?? 1} onChange={setPage} />
      </ListState>
    </section>
  );
}

/** 구간 이름(저·중·고). */
function bandName(t: ReturnType<typeof useTranslations>, band: BandKey): string {
  return t(band === "low" ? "bandLow" : band === "mid" ? "bandMid" : "bandHigh");
}
