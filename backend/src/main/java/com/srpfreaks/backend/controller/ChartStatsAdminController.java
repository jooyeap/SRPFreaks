package com.srpfreaks.backend.controller;

import com.srpfreaks.backend.dto.ChartStatsResponse.ChartBands;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartDetail;
import com.srpfreaks.backend.dto.ChartStatsResponse.ChartListPage;
import com.srpfreaks.backend.dto.ChartStatsResponse.DeviationRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderDistributionPage;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.FolderUserRecords;
import com.srpfreaks.backend.dto.ChartStatsResponse.Page;
import com.srpfreaks.backend.dto.ChartStatsResponse.PlayerRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.PopularityRow;
import com.srpfreaks.backend.dto.ChartStatsResponse.Summary;
import com.srpfreaks.backend.dto.ChartStatsResponse.UndecidedRow;
import com.srpfreaks.backend.security.AuthenticatedUser;
import com.srpfreaks.backend.service.ChartStatsListService;
import com.srpfreaks.backend.service.ChartStatsService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;

/**
 * 서열표 분석 API (D77, ROOT·ADMIN). 읽기 전용이고 공개 읽기 경로(PublicReadPaths)에 넣지 않았다.
 * 권한은 세 겹이다: 주소 규칙(/api/v1/admin/** → ADMIN 이상), 이 클래스의 @PreAuthorize, 서비스의 DB 역할 확인. 일반 USER는 403, 비로그인은 401이다.
 *
 * 정렬 값(sort, range)은 서비스의 화이트리스트로 검사한다(허용 밖 값은 400). 목록은 모두 페이지네이션이다(page, size).
 * 감사 로그는 쓰지 않는다(읽기 전용 조회).
 */
@RestController
@RequestMapping("/api/v1/admin/chart-stats")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class ChartStatsAdminController {

    private final ChartStatsService chartStatsService;
    private final ChartStatsListService chartStatsListService;

    /**
     * 곡 목록(D122): 편차·인기·미정을 필터 + 정렬로 합친 목록. 모든 값은 화이트리스트로 검사하고 밖의 값은 400이다(숫자도 문자열로 받아 서비스가 검사한다).
     * q = 곡 검색어, part = guitar|bass, difficulty = BAS|ADV|EXT|MAS(여러 개), pattern = 단일|복합(단일)|복합|이중|삼중(여러 개), tier = all|set|undecided,
     * tierMin·tierMax = 기준 난이도 구간, minPlayers = 기본 3(0이면 소표본 포함), basis = all|pattern|part(D121),
     * sort = deviation|avg|players|records|recent7, dir = desc|asc(기본 desc). 페이지 기본·최대 50.
     */
    @GetMapping("/charts")
    public ChartListPage charts(@AuthenticationPrincipal AuthenticatedUser actor,
                                @RequestParam(required = false) String q,
                                @RequestParam(required = false) String part,
                                @RequestParam(required = false) List<String> difficulty,
                                @RequestParam(required = false) List<String> pattern,
                                @RequestParam(required = false) String tier,
                                @RequestParam(required = false) String tierMin,
                                @RequestParam(required = false) String tierMax,
                                @RequestParam(required = false) String minPlayers,
                                @RequestParam(required = false) String basis,
                                @RequestParam(required = false) String sort,
                                @RequestParam(required = false) String dir,
                                @RequestParam(defaultValue = "0") int page,
                                @RequestParam(defaultValue = "" + ChartStatsListService.DEFAULT_PAGE_SIZE) int size) {
        return chartStatsListService.list(actor.id(), new ChartStatsListService.Query(q, part, difficulty, pattern, tier, tierMin, tierMax,
                minPlayers, basis, sort, dir, page, size));
    }

    /**
     * 편차 목록. sort = deviation(편차 큰 순, 기본) / avg(평균 높은 순) / players(플레이어 순).
     * basis(D121) = all(같은 폴더의 다른 채보 전체, 기본) / pattern(같은 속성) / part(같은 파트). 밖의 값은 400.
     */
    @GetMapping("/deviation")
    public Page<DeviationRow> deviation(@AuthenticationPrincipal AuthenticatedUser actor,
                                        @RequestParam(required = false) String sort,
                                        @RequestParam(required = false) String basis,
                                        @RequestParam(defaultValue = "0") int page,
                                        @RequestParam(defaultValue = "" + ChartStatsService.DEFAULT_PAGE_SIZE) int size) {
        return chartStatsService.deviation(actor.id(), sort, basis, page, size);
    }

    /** 인기 목록. range = all(전체, 기본) / 7d(최근 7일). */
    @GetMapping("/popularity")
    public Page<PopularityRow> popularity(@AuthenticationPrincipal AuthenticatedUser actor,
                                          @RequestParam(required = false) String range,
                                          @RequestParam(defaultValue = "0") int page,
                                          @RequestParam(defaultValue = "" + ChartStatsService.DEFAULT_PAGE_SIZE) int size) {
        return chartStatsService.popularity(actor.id(), range, page, size);
    }

    /** 폴더(기준 난이도)별 평균 목록. 폴더 곡선 그래프가 한 번에 받도록 size 기본값을 최대(100)로 둔다. */
    @GetMapping("/folders")
    public Page<FolderRow> folders(@AuthenticationPrincipal AuthenticatedUser actor,
                                   @RequestParam(defaultValue = "0") int page,
                                   @RequestParam(defaultValue = "" + ChartStatsService.MAX_PAGE_SIZE) int size) {
        return chartStatsService.folders(actor.id(), page, size);
    }

    /** 폴더 분포(D88): 폴더(0.1 단위)별 공개 유저의 평균 달성률 칸. 폴더 단위 페이지네이션이고 기본 크기를 최대(100)로 둔다. */
    @GetMapping("/folder-distribution")
    public FolderDistributionPage folderDistribution(@AuthenticationPrincipal AuthenticatedUser actor,
                                                     @RequestParam(defaultValue = "0") int page,
                                                     @RequestParam(defaultValue = "" + ChartStatsService.MAX_PAGE_SIZE) int size) {
        return chartStatsService.folderDistribution(actor.id(), page, size);
    }

    /**
     * 폴더 기록 상세(D97): 폴더 분포의 한 유저 평균에 들어간 곡 목록. folder = 기준 난이도(6.4), unit = 0.1(폴더 하나, 기본) / 0.5(folder ~ folder+0.4 묶음).
     * 공개 프로필이 아닌 유저는 404. 목록은 페이지네이션(size 기본·최대 100)이고 합계는 모든 곡으로 낸다.
     */
    @GetMapping("/folders/{folder}/users/{userId}/records")
    public FolderUserRecords folderUserRecords(@AuthenticationPrincipal AuthenticatedUser actor,
                                               @PathVariable BigDecimal folder,
                                               @PathVariable Long userId,
                                               @RequestParam(required = false) String unit,
                                               @RequestParam(defaultValue = "0") int page,
                                               @RequestParam(defaultValue = "" + ChartStatsService.MAX_PAGE_SIZE) int size) {
        return chartStatsService.folderUserRecords(actor.id(), folder, unit, userId, page, size);
    }

    /** 미정 목록: 서열표 기준 난이도가 없는데 공개 유저 기록이 있는 채보. */
    @GetMapping("/undecided")
    public Page<UndecidedRow> undecided(@AuthenticationPrincipal AuthenticatedUser actor,
                                        @RequestParam(defaultValue = "0") int page,
                                        @RequestParam(defaultValue = "" + ChartStatsService.DEFAULT_PAGE_SIZE) int size) {
        return chartStatsService.undecided(actor.id(), page, size);
    }

    /** 채보 요약(인원·기록 수·평균·중앙값·폴더 평균·편차). */
    @GetMapping("/charts/{songDifficultyId}/summary")
    public Summary summary(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable Long songDifficultyId) {
        return chartStatsService.summary(actor.id(), songDifficultyId);
    }

    /**
     * 곡 상세(D123): 요약 + 사분위·구간 개수·±SE·미정 곡의 같은 레벨 확정 채보 요약. basis = all(기본)|pattern|part(D121), 밖의 값은 400.
     * 기존 /summary는 곡 상세 카드가 쓰므로 그대로 둔다.
     */
    @GetMapping("/charts/{songDifficultyId}/detail")
    public ChartDetail detail(@AuthenticationPrincipal AuthenticatedUser actor,
                              @PathVariable Long songDifficultyId,
                              @RequestParam(required = false) String basis) {
        return chartStatsService.detail(actor.id(), songDifficultyId, basis);
    }

    /**
     * 곡 상세의 플레이어 구간별 요약(D124): 저·중·고(레이팅 점수 합계) 인원·평균·중앙값(구간 3명 미만이면 null) + 산점도 점(플레이어 18명 이상일 때만, 아니면 null).
     * 곡 전체 기준 한 번만 낸다(구간을 골라도 새로 계산해 내보내지 않는다). 점은 익명 좌표뿐이다.
     */
    @GetMapping("/charts/{songDifficultyId}/bands")
    public ChartBands bands(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable Long songDifficultyId) {
        return chartStatsService.bands(actor.id(), songDifficultyId);
    }

    /** 채보별 공개 유저 목록. sort = rate(최고 달성률, 기본) / score(총점) / plays(이 곡 횟수). bin(D123) = lt80|s|sp|ss|max(그 달성률 구간만, 밖의 값은 400),
     * band(D124) = low|mid|high(그 레이팅 점수 합계 구간만, 밖의 값은 400). bin과 band를 같이 주면 교집합이다. */
    @GetMapping("/charts/{songDifficultyId}/players")
    public Page<PlayerRow> players(@AuthenticationPrincipal AuthenticatedUser actor,
                                   @PathVariable Long songDifficultyId,
                                   @RequestParam(required = false) String sort,
                                   @RequestParam(required = false) String bin,
                                   @RequestParam(required = false) String band,
                                   @RequestParam(defaultValue = "0") int page,
                                   @RequestParam(defaultValue = "" + ChartStatsService.DEFAULT_PAGE_SIZE) int size) {
        return chartStatsService.players(actor.id(), songDifficultyId, sort, bin, band, page, size);
    }
}
