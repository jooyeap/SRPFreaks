package com.srpfreaks.backend.service;

import com.srpfreaks.backend.service.ChartStatsCalculator.ChartAvg;
import com.srpfreaks.backend.service.ChartStatsCalculator.CompareChart;
import com.srpfreaks.backend.service.ChartStatsCalculator.FolderCompare;
import com.srpfreaks.backend.service.ChartStatsCalculator.FolderStat;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 서열표 분석(D77)의 계산 정의를 직접 계산한 예시값으로 검증한다(DB 없이). */
class ChartStatsCalculatorTest {

    static BigDecimal d(String v) {
        return new BigDecimal(v);
    }

    static ChartAvg chart(long id, String tier, String avg) {
        return new ChartAvg(id, d(tier), avg == null ? null : d(avg));
    }

    // ---- 곡 평균 · 중앙값: 플레이어 3명 미만이면 null

    @Test
    void 플레이어_2명이면_평균과_중앙값이_null이다() {
        assertThat(ChartStatsCalculator.average(d("170.00"), 2)).isNull();
        assertThat(ChartStatsCalculator.median(List.of(d("80.00"), d("90.00")))).isNull();
    }

    @Test
    void 플레이어_3명이면_값이_나온다() {
        // 80.00 + 90.00 + 100.00 = 270.00, / 3 = 90.00
        assertThat(ChartStatsCalculator.average(d("270.00"), 3)).isEqualByComparingTo("90");
        assertThat(ChartStatsCalculator.median(List.of(d("100.00"), d("80.00"), d("90.00")))).isEqualByComparingTo("90");
    }

    @Test
    void 평균은_나눠떨어지지_않아도_반올림하지_않은_값으로_계산한다() {
        // 80 + 90 + 91 = 261 -> 87.0, 70 + 80 + 91 = 241 -> 80.333333...
        assertThat(ChartStatsCalculator.average(d("241.00"), 3)).isEqualByComparingTo("80.333333");
        // 화면에는 둘째 자리까지: 80.33
        assertThat(ChartStatsCalculator.display(ChartStatsCalculator.average(d("241.00"), 3))).isEqualByComparingTo("80.33");
    }

    @Test
    void 중앙값은_짝수_명이면_가운데_두_값의_평균이다() {
        // 70, 80, 90, 100 -> (80 + 90) / 2 = 85
        assertThat(ChartStatsCalculator.median(List.of(d("100"), d("70"), d("90"), d("80")))).isEqualByComparingTo("85");
        // 홀수 명이면 가운데 값: 60, 95, 99 -> 95 (평균은 84.67로 달라진다)
        assertThat(ChartStatsCalculator.median(List.of(d("99"), d("60"), d("95")))).isEqualByComparingTo("95");
    }

    // ---- 폴더 평균: 자기 곡 제외, 표본 부족 곡 제외, 곡마다 같은 비중, 3개 미만이면 null

    @Test
    void 폴더_평균은_자기_곡을_뺀_다른_곡들의_평균을_다시_평균한다() {
        // 폴더 6.0: A(자기)=95, B=80, C=90, D=70 -> 자기를 뺀 (80 + 90 + 70) / 3 = 80
        List<ChartAvg> folder = List.of(chart(1, "6.0", "95"), chart(2, "6.0", "80"), chart(3, "6.0", "90"), chart(4, "6.0", "70"));
        assertThat(ChartStatsCalculator.folderAverage(1L, folder)).isEqualByComparingTo("80");
        // 자기 곡 편차 = 95 - 80 = +15
        assertThat(ChartStatsCalculator.deviation(d("95"), ChartStatsCalculator.folderAverage(1L, folder))).isEqualByComparingTo("15");
    }

    @Test
    void 곡마다_같은_비중이라_플레이어가_많은_곡이_평균을_끌지_않는다() {
        // 플레이어 수와 상관없이 곡 평균끼리만 평균한다: (60 + 90 + 90) / 3 = 80 (플레이어 가중이면 달라질 값)
        List<ChartAvg> folder = List.of(chart(1, "6.0", "99"), chart(2, "6.0", "60"), chart(3, "6.0", "90"), chart(4, "6.0", "90"));
        assertThat(ChartStatsCalculator.folderAverage(1L, folder)).isEqualByComparingTo("80");
    }

    @Test
    void 표본_부족_곡은_폴더_평균에서_빠진다() {
        // B는 표본 부족(null). 자기를 뺀 표본 충분 곡은 C, D, E = 90, 80, 70 -> 80
        List<ChartAvg> folder = List.of(chart(1, "6.0", "95"), chart(2, "6.0", null), chart(3, "6.0", "90"),
                chart(4, "6.0", "80"), chart(5, "6.0", "70"));
        assertThat(ChartStatsCalculator.folderAverage(1L, folder)).isEqualByComparingTo("80");
    }

    @Test
    void 비교할_곡이_2개면_폴더_평균이_null이고_3개면_값이_나온다() {
        List<ChartAvg> two = List.of(chart(1, "6.0", "95"), chart(2, "6.0", "80"), chart(3, "6.0", "90"));
        assertThat(ChartStatsCalculator.folderAverage(1L, two)).isNull();
        assertThat(ChartStatsCalculator.deviation(d("95"), ChartStatsCalculator.folderAverage(1L, two))).isNull();

        List<ChartAvg> three = List.of(chart(1, "6.0", "95"), chart(2, "6.0", "80"), chart(3, "6.0", "90"), chart(4, "6.0", "70"));
        assertThat(ChartStatsCalculator.folderAverage(1L, three)).isEqualByComparingTo("80");
    }

    @Test
    void 자기_곡이_표본_부족이면_편차가_null이다() {
        List<ChartAvg> folder = List.of(chart(1, "6.0", null), chart(2, "6.0", "80"), chart(3, "6.0", "90"), chart(4, "6.0", "70"));
        BigDecimal folderAvg = ChartStatsCalculator.folderAverage(1L, folder);
        assertThat(folderAvg).isEqualByComparingTo("80");
        assertThat(ChartStatsCalculator.deviation(null, folderAvg)).isNull();
    }

    @Test
    void 편차는_마이너스가_될_수_있고_둘째_자리까지_표시한다() {
        // 예시 시안의 계산: 내 87.12 - 같은 티어 89.47 = -2.35
        assertThat(ChartStatsCalculator.display(ChartStatsCalculator.deviation(d("87.12"), d("89.47")))).isEqualByComparingTo("-2.35");
    }

    // ---- 폴더 곡선: 곡 수 · 평균 · 이전 폴더 대비 증감, 표본 부족 폴더는 건너뜀

    @Test
    void 폴더_곡선은_표본_부족_폴더를_건너뛰고_이전_표본_충분_폴더와_비교한다() {
        Map<BigDecimal, Integer> counts = new TreeMap<>();
        counts.put(d("5.8"), 4);
        counts.put(d("5.9"), 5);   // 표본 충분 곡이 2개뿐 -> 폴더 표본 부족
        counts.put(d("6.0"), 6);
        List<ChartAvg> charts = List.of(
                chart(1, "5.8", "90"), chart(2, "5.8", "80"), chart(3, "5.8", "70"),            // 평균 (90 + 80 + 70) / 3 = 80
                chart(4, "5.9", "88"), chart(5, "5.9", "84"), chart(6, "5.9", null),            // 표본 충분 2개 -> null
                chart(7, "6.0", "75"), chart(8, "6.0", "70"), chart(9, "6.0", "65"));           // 평균 70

        List<FolderStat> curve = ChartStatsCalculator.folderCurve(counts, charts);

        assertThat(curve).hasSize(3);
        assertThat(curve.get(0).tier()).isEqualByComparingTo("5.8");
        assertThat(curve.get(0).chartCount()).isEqualTo(4);
        assertThat(curve.get(0).sampledCharts()).isEqualTo(3);
        assertThat(curve.get(0).avg()).isEqualByComparingTo("80");
        assertThat(curve.get(0).delta()).isNull();                           // 첫 폴더는 비교할 이전이 없다
        assertThat(curve.get(1).avg()).isNull();                             // 5.9는 표본 부족
        assertThat(curve.get(1).delta()).isNull();
        assertThat(curve.get(2).avg()).isEqualByComparingTo("70");
        assertThat(curve.get(2).delta()).isEqualByComparingTo("-10");        // 5.9를 건너뛰고 5.8(80) 대비 -10
    }

    @Test
    void 기록이_없는_폴더도_곡_수와_함께_나온다() {
        Map<BigDecimal, Integer> counts = new TreeMap<>();
        counts.put(d("5.0"), 7);
        List<FolderStat> curve = ChartStatsCalculator.folderCurve(counts, List.of());
        assertThat(curve).hasSize(1);
        assertThat(curve.get(0).chartCount()).isEqualTo(7);
        assertThat(curve.get(0).sampledCharts()).isZero();
        assertThat(curve.get(0).avg()).isNull();
    }

    // ---- 표준오차(D121): 손으로 계산한 값

    static CompareChart cc(long id, String part, String pattern, String avg) {
        return new CompareChart(id, d("6.0"), part, pattern, avg == null ? null : d(avg));
    }

    @Test
    void 곡_SE는_표본_SD를_루트_n으로_나눈_값이다() {
        // 값 [90, 94, 98]: 평균 94, 편차 제곱 16 + 0 + 16 = 32, 표본 분산 32 / 2 = 16, 표본 SD 4, SE = 4 / √3 = 2.309401
        // 쿼리가 주는 합 282, 제곱합 8100 + 8836 + 9604 = 26540에서도 같은 값이 나온다: (26540 - 282² / 3) / 2 = (26540 - 26508) / 2 = 16
        assertThat(ChartStatsCalculator.sampleSd(List.of(d("90"), d("94"), d("98")))).isEqualByComparingTo("4");
        assertThat(ChartStatsCalculator.songSe(d("282.00"), d("26540"), 3)).isEqualByComparingTo("2.309401");
    }

    @Test
    void 곡_SE는_플레이어_2명이면_null이다() {
        assertThat(ChartStatsCalculator.songSe(d("184.00"), d("16936"), 2)).isNull();
        assertThat(ChartStatsCalculator.songSe(d("90.00"), d("8100"), 1)).isNull();
    }

    @Test
    void 곡_SE는_모두_같은_값이면_0이다() {
        // 90, 90, 90: 분산 0 (부동소수 오차로 음수가 나오지 않는다)
        assertThat(ChartStatsCalculator.songSe(d("270.00"), d("24300"), 3)).isEqualByComparingTo("0");
    }

    @Test
    void 폴더_SE는_비교_채보_평균값의_표본_SD를_루트_개수로_나눈_값이다() {
        // 비교 채보 평균 [90, 94, 98] -> 폴더 평균 94, SD 4, 폴더 SE = 4 / √3 = 2.309401
        FolderCompare c = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.ALL,
                List.of(cc(1, "GUITAR", "단일", "90"), cc(2, "BASS", "이중", "94"), cc(3, "GUITAR", "단일", "98"), cc(99, "GUITAR", "단일", "50")));

        assertThat(c.compareCharts()).isEqualTo(3);   // 자기 자신(99)은 빠진다
        assertThat(c.avg()).isEqualByComparingTo("94");
        assertThat(c.se()).isEqualByComparingTo("2.309401");
    }

    @Test
    void 비교_채보가_2개면_폴더_평균과_SE가_null이고_3개면_값이_나온다() {
        List<CompareChart> two = List.of(cc(1, "GUITAR", "단일", "90"), cc(2, "GUITAR", "단일", "94"));
        FolderCompare c2 = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.ALL, two);
        assertThat(c2.compareCharts()).isEqualTo(2);   // 실제 비교 채보 수는 알려 준다
        assertThat(c2.avg()).isNull();
        assertThat(c2.se()).isNull();

        FolderCompare c3 = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.ALL,
                List.of(cc(1, "GUITAR", "단일", "90"), cc(2, "GUITAR", "단일", "94"), cc(3, "GUITAR", "단일", "98")));
        assertThat(c3.avg()).isEqualByComparingTo("94");
        assertThat(c3.se()).isNotNull();
    }

    @Test
    void 표본_부족_채보는_비교에서_빠진다() {
        FolderCompare c = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.ALL,
                List.of(cc(1, "GUITAR", "단일", "90"), cc(2, "GUITAR", "단일", "94"), cc(3, "GUITAR", "단일", null)));

        assertThat(c.compareCharts()).isEqualTo(2);
        assertThat(c.avg()).isNull();
    }

    @Test
    void 편차_오차폭은_곡_SE와_폴더_SE의_제곱합의_루트다() {
        // √(3² + 4²) = 5
        assertThat(ChartStatsCalculator.deviationSe(d("3"), d("4"))).isEqualByComparingTo("5");
        // 둘 다 2.309401이면 √(2 × 5.333333) = 3.265986
        assertThat(ChartStatsCalculator.deviationSe(d("2.309401"), d("2.309401"))).isEqualByComparingTo("3.265986");
        assertThat(ChartStatsCalculator.deviationSe(null, d("4"))).isNull();
        assertThat(ChartStatsCalculator.deviationSe(d("3"), null)).isNull();
    }

    // ---- 비교 기준(basis)에 따라 폴더 평균이 다르다

    @Test
    void 기준에_따라_같은_폴더라도_폴더_평균이_다르다() {
        // 폴더 6.0, 보고 있는 채보(99)는 Guitar·단일. 다른 채보 값:
        //  1 Guitar·단일 90, 2 Guitar·단일 80, 3 Guitar·이중 70, 4 Bass·단일 60, 5 Bass·이중 50, 6 Bass·이중 40
        List<CompareChart> folder = List.of(
                cc(1, "GUITAR", "단일", "90"), cc(2, "GUITAR", "단일", "80"), cc(3, "GUITAR", "이중", "70"),
                cc(4, "BASS", "단일", "60"), cc(5, "BASS", "이중", "50"), cc(6, "BASS", "이중", "40"), cc(99, "GUITAR", "단일", "100"));

        FolderCompare all = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.ALL, folder);
        FolderCompare pattern = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.PATTERN, folder);
        FolderCompare part = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.PART, folder);

        // all: (90+80+70+60+50+40) / 6 = 65
        assertThat(all.compareCharts()).isEqualTo(6);
        assertThat(all.avg()).isEqualByComparingTo("65");
        // pattern(단일): 1, 2, 4 -> (90+80+60) / 3 = 76.666667
        assertThat(pattern.compareCharts()).isEqualTo(3);
        assertThat(pattern.avg()).isEqualByComparingTo("76.666667");
        // part(Guitar): 1, 2, 3 -> (90+80+70) / 3 = 80
        assertThat(part.compareCharts()).isEqualTo(3);
        assertThat(part.avg()).isEqualByComparingTo("80");
    }

    @Test
    void 기준을_좁혀_비교_채보가_3개_미만이면_null이다() {
        List<CompareChart> folder = List.of(
                cc(1, "GUITAR", "단일", "90"), cc(2, "GUITAR", "단일", "80"), cc(3, "BASS", "이중", "70"), cc(4, "BASS", "이중", "60"));

        FolderCompare part = ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.PART, folder);   // Guitar는 1, 2 두 개뿐

        assertThat(part.compareCharts()).isEqualTo(2);
        assertThat(part.avg()).isNull();
        assertThat(ChartStatsCalculator.folderCompare(99L, "GUITAR", "단일", CompareBasis.ALL, folder).avg()).isNotNull();   // 전체는 4개라 값이 있다
    }

    @Test
    void 비교_기준은_화이트리스트이고_비우면_all이다() {
        assertThat(CompareBasis.parse(null)).isEqualTo(CompareBasis.ALL);
        assertThat(CompareBasis.parse(" ")).isEqualTo(CompareBasis.ALL);
        assertThat(CompareBasis.parse("pattern")).isEqualTo(CompareBasis.PATTERN);
        assertThat(CompareBasis.parse("part")).isEqualTo(CompareBasis.PART);
        assertThatThrownBy(() -> CompareBasis.parse("PART")).isInstanceOf(com.srpfreaks.backend.common.error.ApiException.class);
        assertThatThrownBy(() -> CompareBasis.parse("x; DROP")).isInstanceOf(com.srpfreaks.backend.common.error.ApiException.class);
    }

    // ---- 사분위·구간 개수·같은 레벨 요약 (D123)

    private static List<BigDecimal> rates(String... values) {
        return java.util.Arrays.stream(values).map(BigDecimal::new).toList();
    }

    @Test
    void 사분위는_플레이어_5명_미만이면_null이다() {
        assertThat(ChartStatsCalculator.quartiles(rates("90", "92", "94", "96"))).isNull();   // n=4
        assertThat(ChartStatsCalculator.quartiles(rates())).isNull();
    }

    @Test
    void 사분위_n이_5면_가운데_값을_뺀_아래_위_절반의_중앙값이다() {
        // [90, 92, 94, 96, 98]: 중앙 94, 아래 [90, 92] -> 91, 위 [96, 98] -> 97
        ChartStatsCalculator.Quartiles q = ChartStatsCalculator.quartiles(rates("98", "90", "94", "92", "96"));   // 순서가 섞여 들어와도 정렬한다

        assertThat(q.q1()).isEqualByComparingTo("91");
        assertThat(q.q3()).isEqualByComparingTo("97");
    }

    @Test
    void 사분위_n이_6이면_반으로_가른_절반의_중앙값이다() {
        // [88, 90, 92, 94, 96, 98]: 아래 [88, 90, 92] -> 90, 위 [94, 96, 98] -> 96
        ChartStatsCalculator.Quartiles q = ChartStatsCalculator.quartiles(rates("88", "90", "92", "94", "96", "98"));

        assertThat(q.q1()).isEqualByComparingTo("90");
        assertThat(q.q3()).isEqualByComparingTo("96");
    }

    @Test
    void 사분위_n이_8이면_절반이_짝수_개라_가운데_두_값의_평균이다() {
        // [80, 82, 84, 86, 88, 90, 92, 94]: 아래 [80, 82, 84, 86] -> 83, 위 [88, 90, 92, 94] -> 91
        ChartStatsCalculator.Quartiles q = ChartStatsCalculator.quartiles(rates("80", "82", "84", "86", "88", "90", "92", "94"));

        assertThat(q.q1()).isEqualByComparingTo("83");
        assertThat(q.q3()).isEqualByComparingTo("91");
    }

    @Test
    void 구간_개수는_플레이어_3명_미만이면_null이고_3명이면_나온다() {
        assertThat(ChartStatsCalculator.binCounts(rates("70", "85"))).isNull();                 // n=2
        // n=3: 시안 ⑥ 예시 (~80: 2, S: 1)
        assertThat(ChartStatsCalculator.binCounts(rates("70.00", "79.99", "80.00"))).containsExactly(2, 1, 0, 0, 0);
    }

    @Test
    void 구간_개수는_다섯_구간에_나누어_세고_합이_인원과_같다() {
        int[] counts = ChartStatsCalculator.binCounts(rates("10", "79.99", "80", "87.49", "87.50", "94.99", "95", "99.99", "100.00", "100.00"));

        assertThat(counts).containsExactly(2, 2, 2, 2, 2);
        assertThat(java.util.Arrays.stream(counts).sum()).isEqualTo(10);
    }

    @Test
    void 같은_레벨_확정_채보가_3개_미만이면_null이다() {
        assertThat(ChartStatsCalculator.levelPeers(rates("6.2", "6.9"))).isNull();
        assertThat(ChartStatsCalculator.levelPeers(rates())).isNull();
    }

    @Test
    void 같은_레벨_확정_채보_3개는_개수_최소_중앙_최대를_낸다() {
        ChartStatsCalculator.LevelPeerStats stats = ChartStatsCalculator.levelPeers(rates("6.9", "6.2", "6.5"));

        assertThat(stats.count()).isEqualTo(3);
        assertThat(stats.min()).isEqualByComparingTo("6.2");
        assertThat(stats.median()).isEqualByComparingTo("6.5");
        assertThat(stats.max()).isEqualByComparingTo("6.9");
    }

    @Test
    void 같은_레벨_확정_채보가_짝수_개면_중앙은_가운데_두_값의_평균이다() {
        // [6.2, 6.4, 6.5, 6.9] -> (6.4 + 6.5) / 2 = 6.45
        assertThat(ChartStatsCalculator.levelPeers(rates("6.5", "6.9", "6.2", "6.4")).median()).isEqualByComparingTo("6.45");
    }
}
