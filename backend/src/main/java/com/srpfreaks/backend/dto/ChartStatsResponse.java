package com.srpfreaks.backend.dto;

import com.srpfreaks.backend.dto.SkillResponse.PlayerTierResponse;
import com.srpfreaks.backend.entity.AchievementStage;
import com.srpfreaks.backend.entity.DifficultyType;
import com.srpfreaks.backend.entity.InstrumentPart;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * 서열표 분석(D77)의 응답 모양들. ROOT·ADMIN만 받는 읽기 전용 숫자다.
 *
 * 개인정보: 공개(profile_public) + ACTIVE 유저의 SRN+ 기록만 집계한다. 이메일·역할·Google ID는 필드로 만들지 않았다(실수로 내보낼 수 없게).
 * 유저가 드러나는 곳은 {@link PlayerRow}뿐이고, 거기도 유저 목록(D26)에서 이미 보이는 값(닉네임·티어·총점)과 이 채보의 본인 기록뿐이다.
 * 판정 라벨(쉬움/어려움 후보, 역전, 적정 등)은 어디에도 없다. 숫자와 순서만 있다.
 *
 * 평균·중앙값·폴더 평균·편차가 null이면 표본 부족이다(플레이어 3명 미만, 폴더 비교 채보 3개 미만). 숫자는 소수 둘째 자리까지 반올림해서 내보낸다.
 */
public final class ChartStatsResponse {

    private ChartStatsResponse() {
    }

    /** 목록 응답 공통 틀: 페이지 + 집계 기준(화면의 "집계 기준" 안내가 쓰는 값). */
    public record Page<T>(List<T> content, int page, int size, long totalElements, int totalPages, Meta meta) {
    }

    /**
     * publicUsers = 집계 기준의 공개 유저 수, minPlayers/minFolderCharts = 표본 기준, recentDays = 최근 기록 증가분의 기간(일).
     * generatedAt(D122) = 이 응답을 집계한 시각(UTC). 화면의 "집계 12-22 13:40" 신뢰 줄이 Asia/Seoul로 바꿔 보여 준다.
     */
    public record Meta(int publicUsers, int minPlayers, int minFolderCharts, int recentDays, Instant generatedAt) {
    }

    /** 채보의 이름. tier는 서열표 기준 난이도(0.1 단위)이고 없으면 null(미정). */
    public record Chart(Long songDifficultyId, Long songId, String title, InstrumentPart part, DifficultyType difficulty,
                        BigDecimal level, BigDecimal tier) {
    }

    /**
     * 편차 목록 한 줄. deviation = avgRate - folderAvgRate(%p). folderSampleCharts = 폴더 평균에 쓴 비교 채보 수(폴더 표본 부족이면 0).
     * D121: compareCharts = 비교에 쓸 수 있었던 채보 수(3개 미만이면 폴더 평균이 null이어도 실제 수), basis = 비교 기준(all/pattern/part),
     * songSe = 유저별 최고 달성률의 표본 SD ÷ √n(플레이어 3명 이상일 때만), folderSe = 비교 채보 평균값의 표본 SD ÷ √비교 채보 수(3개 이상일 때만),
     * deviationSe = √(songSe² + folderSe²)(둘 다 있을 때만). 값은 소수 둘째 자리로 반올림해 내려 준다. 판정 값은 없다.
     */
    public record DeviationRow(Chart chart, int players, long records, BigDecimal avgRate, BigDecimal folderAvgRate,
                               BigDecimal deviation, int folderSampleCharts, int compareCharts, String basis,
                               BigDecimal songSe, BigDecimal folderSe, BigDecimal deviationSe) {
    }

    /**
     * 곡 목록(D122) 한 줄. 레이팅 후보 채보와 미정 채보가 한 목록에 섞인다.
     * chart.tier가 null이면 미정이고, 그 줄의 folderAvgRate·deviation·compareCharts·folderSe·deviationSe는 null이다(편차는 기준 난이도가 있어야 낸다).
     * pattern = 서열표 속성 글자(없으면 null). players = 유저별 최고 달성률 1개로 센 플레이어 수, records = 저장 횟수, recent7 = 최근 7일 증가분.
     * avgRate·songSe는 플레이어 3명 미만이면 null이다. lowSample = 플레이어 5명 미만(값이 쉽게 흔들림, 화면이 점선·옅은 글자로 약하게 보인다).
     * deviation·SE 정의는 D121과 같다(`ChartStatsCalculator` 한 곳). 판정 값은 없다.
     */
    public record ChartListRow(Chart chart, String pattern, int players, long records, long recent7, BigDecimal avgRate,
                               BigDecimal folderAvgRate, BigDecimal deviation, Integer compareCharts, BigDecimal songSe,
                               BigDecimal folderSe, BigDecimal deviationSe, boolean lowSample) {
    }

    /**
     * 곡 목록 응답. sortApplied = 실제로 쓴 정렬(미정만 고르면 편차 정렬이 불가해 records로 바뀐다), dir = 쓴 방향(desc/asc),
     * basis = 쓴 비교 기준(all/pattern/part), minPlayers = 쓴 최소 플레이어 수 필터. totalElements = 필터 결과 전체 개수(쪽으로 자르기 전).
     */
    public record ChartListPage(List<ChartListRow> content, int page, int size, long totalElements, int totalPages, Meta meta,
                                String sortApplied, String dir, String basis, int minPlayers) {
    }

    /** 인기 목록 한 줄. records = 저장 횟수, players = 사람 수, recentRecords = 최근 7일 증가분(Asia/Seoul 달력 기준). */
    public record PopularityRow(Chart chart, long records, int players, long recentRecords) {
    }

    /** 폴더 한 줄. chartCount = 서열표 채보 수(기록 없는 채보 포함), sampledCharts = 평균에 쓴 표본 충분 채보 수. avgRate가 null이면 폴더 표본 부족. */
    public record FolderRow(BigDecimal tier, int chartCount, int sampledCharts, BigDecimal avgRate, BigDecimal deltaFromPrevious) {
    }

    /** 미정 목록 한 줄: 서열표 기준 난이도가 없는데 공개 유저 기록이 있는 채보(서열표에 아예 없는 채보 포함). */
    public record UndecidedRow(Chart chart, long records, int players) {
    }

    /** 채보 요약(곡 상세 관리자 카드·유저별 상세 맨 위). 기록이 없는 채보도 0명으로 내려간다. */
    public record Summary(Chart chart, int players, long records, BigDecimal avgRate, BigDecimal medianRate,
                          BigDecimal folderAvgRate, BigDecimal deviation, int folderSampleCharts, Meta meta) {
    }

    /**
     * 곡 상세(D123). 곡 요약(Summary)에 신뢰 줄·범위 막대·히스토그램이 쓰는 값을 더한 응답이다(Summary는 곡 상세 카드가 쓰므로 그대로 둔다).
     * pattern = 서열표 속성 글자(없으면 null). basis = 쓴 비교 기준, compareCharts = 비교에 쓸 수 있었던 채보 수(3개 미만이어도 실제 수),
     * songSe·folderSe·deviationSe = D121 정의(표본이 모자라면 null). q1Rate·q3Rate = 사분위(플레이어 5명 미만이면 null),
     * bins = 히스토그램 구간 개수(플레이어 3명 미만이면 null), levelPeers = 미정 곡만(같은 레벨 서열표 확정 채보가 3개 미만이면 null),
     * lowSample = 플레이어 5명 미만. **개별 유저 값은 없다**(개수·요약 숫자뿐). 판정 값도 없다.
     */
    public record ChartDetail(Chart chart, String pattern, int players, long records, BigDecimal avgRate, BigDecimal medianRate,
                              BigDecimal q1Rate, BigDecimal q3Rate, BigDecimal folderAvgRate, BigDecimal deviation, int folderSampleCharts,
                              int compareCharts, String basis, BigDecimal songSe, BigDecimal folderSe, BigDecimal deviationSe,
                              Bins bins, LevelPeers levelPeers, boolean lowSample, Meta meta) {
    }

    /** 히스토그램 구간 개수: lt80 = 80 미만, s = 80~87.49, sp = 87.50~94.99, ss = 95~99.99, max = 100.00(달성 단계 규칙과 같은 경계, RateBin). */
    public record Bins(int lt80, int s, int sp, int ss, int max) {
    }

    /** 미정 곡 상세: 같은 레벨 값을 가진 서열표 확정 채보(기준 난이도 있음)의 개수·최소·중앙·최대(0.1 단위 기준 난이도, 중앙은 짝수 개일 때 소수 둘째 자리). 사실 정보뿐이다. */
    public record LevelPeers(int count, BigDecimal min, BigDecimal median, BigDecimal max) {
    }

    /**
     * 곡 상세의 플레이어 구간별 요약(D124). bands는 항상 저·중·고 3줄이고, 구간 인원이 3명 미만이면 평균·중앙값이 null이다(인원 players는 그대로).
     * 숨김은 신뢰도 기준이지 개인 보호가 아니다. points는 플레이어가 scatterMinPlayers(18)명 이상일 때만 있고 아니면 null이다(익명 점 좌표만, 식별 필드 없음). 18은 서버 상수라 화면 문구는 이 값을 읽는다.
     * 이 요약은 항상 곡 전체 기준 한 번만 낸다: 구간을 골라 목록을 거를 때 그 구간의 평균·SE를 새로 계산해 내보내지 않는다.
     */
    public record ChartBands(int players, int scatterMinPlayers, List<BandSummary> bands, List<ScatterPoint> points) {
    }

    /**
     * 구간 한 줄. band = low|mid|high(PlayerBand). avgRate·medianRate·minRate·maxRate는 구간 인원이 3명 미만이면 null.
     * minRate·maxRate는 시안 ⑨의 구간 막대(그 구간 플레이어의 최저~최고 달성률)를 그리는 값이고 개인 식별 정보가 아니다.
     */
    public record BandSummary(String band, int players, BigDecimal avgRate, BigDecimal medianRate, BigDecimal minRate, BigDecimal maxRate) {
    }

    /** 산점도의 점 하나: 가로 = 그 플레이어의 레이팅 점수 합계, 세로 = 이 곡의 최고 달성률. 닉네임·유저 id·티어 이름은 넣지 않는다. */
    public record ScatterPoint(BigDecimal score, BigDecimal rate) {
    }

    /** 채보별 공개 유저 한 줄. 총점·티어는 그 유저의 레이팅(유저 목록 D26과 같은 계산)이다. */
    public record PlayerRow(Long userId, String nickname, PlayerTierResponse tier, BigDecimal totalScore, BigDecimal bestRate,
                            long playCount, Instant lastPlayedAt) {
    }

    /**
     * 폴더 분포(D88). content = 기준 난이도 폴더(0.1 단위, 오름차순)와 그 폴더의 유저별 칸, users = 이 쪽에 나오는 공개 유저(닉네임·티어 한 번씩).
     * 목록은 페이지네이션 규칙대로 폴더 단위로 자른다(기본·최대 100폴더라 화면이 한 번에 받는다).
     */
    public record FolderDistributionPage(List<DistFolder> content, int page, int size, long totalElements, int totalPages,
                                         List<DistUser> users, Meta meta) {
    }

    /** 폴더 한 개와 그 폴더의 공개 유저 칸들. 유저가 minPlayers명 미만이어도 내려 주고 화면이 표본 부족으로 처리한다. */
    public record DistFolder(BigDecimal tier, List<DistCell> cells) {
    }

    /**
     * 한 유저의 한 폴더: 채보 수와 최고 달성률 합. 평균은 화면이 sumRate / charts로 낸다(0.5 단위 묶음도 정확히 같은 가중 평균이 된다).
     * lastRecordedAt = 그 폴더의 채보 기록을 가장 최근에 저장·수정한 시각(UTC). 화면이 Asia/Seoul 날짜로 바꾸고, 0.5 단위 묶음은 가장 늦은 값을 쓴다.
     */
    public record DistCell(Long userId, int charts, BigDecimal sumRate, Instant lastRecordedAt) {
    }

    /** 점 색·말풍선용 유저. 티어는 유저 목록(D26)과 같은 계산이고, 레이팅 계산이 불가능하면 null이다. 이메일·역할·Google ID는 없다. */
    public record DistUser(Long userId, String nickname, PlayerTierResponse tier, BigDecimal totalScore) {
    }

    /**
     * 폴더 분포 상세(D97): 한 유저가 한 폴더(0.5 묶음이면 tierFrom ~ tierTo)에서 기록한 채보와 평균 계산 근거.
     * countedCharts·sumRate·avgRate는 폴더 분포의 점·표와 같은 조건(레이팅에 계산되는 채보)으로 센 값이라 sumRate ÷ countedCharts = avgRate(소수 둘째 자리 반올림)이다.
     * excludedCharts = 같은 폴더에 기록은 있지만 평균에서 빠진 채보 수(레이팅 제외 등). content는 한 쪽 분량이고 합계는 모든 채보로 낸다(쪽을 넘겨도 같다).
     * 이메일·역할·Google ID는 없다.
     */
    public record FolderUserRecords(Long userId, String nickname, BigDecimal tierFrom, BigDecimal tierTo, int countedCharts,
                                    BigDecimal sumRate, BigDecimal avgRate, int excludedCharts, List<FolderRecord> content,
                                    int page, int size, long totalElements, int totalPages) {
    }

    /** 상세의 한 줄. bestRate = 그 채보의 최고 달성률, stage = 달성 단계(AchievementStage.of), savedAt = 마지막 저장·수정 시각(UTC), counted = 평균에 들어갔는가. */
    public record FolderRecord(Chart chart, BigDecimal bestRate, boolean fullCombo, AchievementStage stage, Instant savedAt, boolean counted) {
    }
}
