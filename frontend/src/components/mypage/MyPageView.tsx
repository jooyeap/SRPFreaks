"use client";

import { RatingView } from "@/components/rating/RatingView";
import { SeasonPending } from "@/components/season/SeasonPending";
import { MyListsTab } from "@/components/mylists/MyListsTab";
import { SetlistTab } from "@/components/setlist/SetlistTab";
import { AnalysisTab } from "@/components/mypage/AnalysisTab";
import { StatsTab } from "@/components/mypage/StatsTab";
import { RivalTab } from "@/components/rivals/RivalTab";
import { MY_PAGE_SUB_VIEWS, MY_PAGE_TABS, hasSubViews, type MyPageState } from "@/lib/my-page";
import { useSeasonMode } from "@/lib/season-mode";
import Link from "next/link";
import { useTranslations } from "next-intl";

/**
 * 마이페이지: `레이팅 | 통계 | 리스트 | 라이벌` 밑줄 탭(D75). 전체 달성 현황은 통계 탭 안(StatsTab)에서 보인다.
 * 탭 안에 하위 항목이 2개 이상이면 글자로 된 하위 전환(`내 레이팅 · 분석`)을 그린다. 레이팅 탭(내 레이팅 · 분석)과 리스트 탭(세트리스트 · 내 리스트)이 해당한다.
 * 제목은 화면 읽기용으로만 두고 탭이 맨 위에 온다. `최근 플레이 가져오기`는 레이팅 탭의 하위 전환 줄 오른쪽 끝 글자 링크다(D112 개정, 2026-12-24).
 * 선택한 탭·하위 전환·통계 기준은 부모(주소 쿼리)가 들고 있고 여기서는 바꿔 달라고 요청만 한다(table 화면과 같은 방식).
 */
export function MyPageView({ userId, state, onStateChange }: { userId: number; state: MyPageState; onStateChange: (state: MyPageState) => void }) {
  const t = useTranslations();
  const { tab } = state;
  // 분석과 라이벌은 지금 시즌 점수로만 계산한다. 다음 시즌 모드(D133)에서는 안내로 바꾼다
  const seasonOn = useSeasonMode();
  const subViews = MY_PAGE_SUB_VIEWS[tab];
  const tabLabelKey = MY_PAGE_TABS.find((item) => item.value === tab)?.labelKey ?? "MyPage.tabRating";

  return (
    <div className="flex flex-col gap-2">
      <h1 className="sr-only">{t("MyPage.title")}</h1>

      <div className="flex flex-col gap-3">
        {/* 상위 탭 네 개는 360px(일본어 포함)에서도 한 줄에 들어간다. 선택은 색만이 아니라 굵은 글씨와 아래 밑줄(두께)로도 보인다. */}
        <div role="tablist" aria-label={t("MyPage.tabsAria")} className="relative flex border-b border-line">
          {MY_PAGE_TABS.map((item) => {
            const selected = tab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                id={`mypage-tab-${item.value}`}
                aria-selected={selected}
                aria-controls="mypage-panel"
                onClick={() => onStateChange({ ...state, tab: item.value, view: null })}
                className={`-mb-px min-h-11 flex-1 whitespace-nowrap border-b-2 px-1 text-sm ${
                  selected ? "border-transparent font-bold text-fg" : "border-transparent text-fg-sub hover:text-fg"
                }`}
              >
                {t(item.labelKey)}
              </button>
            );
          })}
          {/* 선택 밑줄(D82, 모션 PR 2): 탭마다 밑줄을 두지 않고 막대 하나가 칸 폭(탭은 모두 flex-1)만큼 translateX로 미끄러진다. 위치·두께(2px)는 전의 border-b-2와 같다 */}
          <span
            aria-hidden="true"
            data-testid="mypage-tab-indicator"
            className="motion-indicator pointer-events-none absolute -bottom-px left-0 h-0.5 bg-[var(--stage-ss-bar)]"
            style={{ width: `${100 / MY_PAGE_TABS.length}%`, transform: `translateX(${Math.max(MY_PAGE_TABS.findIndex((item) => item.value === tab), 0) * 100}%)` }}
          />
        </div>

        {hasSubViews(subViews) ? (
          // 하위 전환은 알약이 아니라 점(·)으로 나눈 글자다. 선택된 글자는 굵게 + 밑줄.
          // 글자 버튼은 누르는 칸을 넓히려고 안쪽 여백(px-1.5 = 6px)을 둔다. 그대로 두면 첫 글자가 아래 줄(‹ 리스트 목록, 제목, 카드)보다 6px 들어가 보여서,
          // 줄 전체를 같은 만큼(-ml-1.5) 왼쪽으로 당겨 첫 글자가 다른 줄과 같은 왼쪽 끝에 서게 한다. 눌리는 칸은 그대로고 바깥 여백(16px) 안에서만 6px 넓어진다.
          // 가져오기 링크는 group 밖에 둔다. 하위 전환이 아니라 다른 화면으로 가는 링크라서다.
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <div role="group" aria-label={t(tabLabelKey)} className="-ml-1.5 flex flex-wrap items-center gap-x-1 text-sm">
              {subViews.map((item, index) => {
                const selected = (state.view ?? null) === item.value;
                return (
                  <span key={item.value ?? "default"} className="flex items-center gap-1">
                    {index > 0 ? (
                      <span aria-hidden="true" className="text-fg-faint">
                        ·
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-current={selected ? "true" : undefined}
                      onClick={() => onStateChange({ ...state, view: item.value })}
                      className={`min-h-11 px-1.5 ${selected ? "font-bold text-fg underline decoration-2 underline-offset-4" : "text-fg-sub hover:text-fg"}`}
                    >
                      {t(item.labelKey)}
                    </button>
                  </span>
                );
              })}
            </div>
            {tab === "rating" ? (
              <Link
                href="/import"
                className="ml-auto inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-[13px] font-bold text-fg-sub hover:text-fg"
              >
                {t("MyPage.importLink")}
                <span aria-hidden="true">→</span>
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* key: 탭·하위 전환이 바뀌면 내용 영역을 새로 그려 motion-swap(페이드)이 다시 재생된다. 안쪽 화면은 전환 때 어차피 바뀌는 것들이다(통계 기준 axis 변경은 key에 넣지 않는다) */}
      <div role="tabpanel" id="mypage-panel" key={`${tab}:${state.view ?? ""}`} aria-labelledby={`mypage-tab-${tab}`} className="motion-swap">
        {tab === "rating" ? (
          state.view === "analysis" ? (
            seasonOn ? <SeasonPending /> : <AnalysisTab userId={userId} />
          ) : (
            <RatingView userId={userId} tab={state.ratingTab ?? "list"} onTabChange={(ratingTab) => onStateChange({ ...state, ratingTab })} />
          )
        ) : tab === "list" ? (
          state.view === "mine" ? (
            <MyListsTab userId={userId} />
          ) : (
            <SetlistTab userId={userId} tab={state.setlistTab ?? "mine"} onTabChange={(setlistTab) => onStateChange({ ...state, setlistTab })} />
          )
        ) : tab === "rival" ? (
          seasonOn ? <SeasonPending /> : <RivalTab userId={userId} />
        ) : (
          <StatsTab
            userId={userId}
            axis={state.axis}
            folder={state.folder}
            // 폴더 값은 기준마다 뜻이 달라(난이도 6.6 / 레벨 8.0) 기준을 바꾸면 지운다
            onAxisChange={(axis) => {
              if (axis !== state.axis) onStateChange({ ...state, axis, folder: undefined });
            }}
            onFolderChange={(folder) => onStateChange({ ...state, folder })}
          />
        )}
      </div>
    </div>
  );
}
