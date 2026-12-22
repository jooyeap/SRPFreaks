package com.srpfreaks.backend.service;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * 서열표 분석(D77)의 계산 정의. 상태가 없는 순수 계산이라 DB 없이 테스트한다(수식의 모양이 코드 한 곳에만 있도록).
 * 계산은 반올림하지 않은 BigDecimal로 하고, 화면에 내보낼 때만 {@link #display}로 둘째 자리까지 반올림한다(레이팅과 같은 원칙, D20).
 *
 * 이 클래스는 "판정"을 하지 않는다. 숫자(평균·중앙값·폴더 평균·편차·증감)만 만들고, 쉬움/어려움 같은 라벨은 어디에도 없다.
 */
public final class ChartStatsCalculator {

    /** 곡(채보) 평균·중앙값을 내는 데 필요한 최소 플레이어 수. 그보다 적으면 null("표본 부족"). 개인이 드러나지 않게 하는 기준이기도 하다. */
    public static final int MIN_PLAYERS = 3;
    /** 폴더 평균을 내는 데 필요한 비교 채보 수(표본이 충분한 다른 채보). 그보다 적으면 null("폴더 표본 부족"). */
    public static final int MIN_FOLDER_CHARTS = 3;

    /** 사분위(Q1·Q3)를 내는 데 필요한 최소 플레이어 수(D123). 그보다 적으면 null(화면은 박스 대신 점·표식만 그린다). 값이 쉽게 흔들리는 기준(lowSample)과 같은 5명이다. */
    public static final int MIN_QUARTILE_PLAYERS = 5;

    /** 플레이어별 산점도(D124)를 내는 데 필요한 최소 플레이어 수. 그보다 적으면 점을 내리지 않는다(null). 점이 너무 적으면 모양을 읽을 수 없는 신뢰도 기준이다. */
    public static final int MIN_SCATTER_PLAYERS = 18;

    private static final int SCALE = 6;
    /** 제곱근 계산 정밀도(유효 자릿수). 결과는 SCALE로 맞춘다. */
    private static final MathContext SQRT = new MathContext(30, RoundingMode.HALF_UP);

    private ChartStatsCalculator() {
    }

    /** 폴더 계산에 쓰는 채보 한 개의 평균. avg가 null이면 표본 부족이라 폴더 평균에서 빠진다. */
    public record ChartAvg(Long chartId, BigDecimal tier, BigDecimal avg) {
    }

    /** 폴더(같은 기준 난이도) 한 줄. avg는 표본이 충분한 채보가 {@link #MIN_FOLDER_CHARTS}개 이상일 때만 있다. delta는 이전 표본 충분 폴더 대비 증감. */
    public record FolderStat(BigDecimal tier, int chartCount, int sampledCharts, BigDecimal avg, BigDecimal delta) {
    }

    /**
     * 편차(D121)용 폴더 비교 채보 한 개. part(GUITAR/BASS)·pattern(속성 라벨)은 비교 기준(basis)을 거르는 데만 쓰고, avg가 null이면 표본 부족이라 비교에서 빠진다.
     * 이 채보들은 전부 레이팅 후보(ChartStatsMapper.findDeviationAggregates)라서 곡 평균과 폴더 평균이 같은 모집단이다.
     */
    public record CompareChart(Long chartId, BigDecimal tier, String part, String pattern, BigDecimal avg) {
    }

    /** 폴더 비교 결과. compareCharts = 비교에 쓸 수 있는 채보 수(3개 미만이어도 실제 수를 알려 준다), avg·se는 compareCharts가 {@link #MIN_FOLDER_CHARTS} 이상일 때만 있다. */
    public record FolderCompare(int compareCharts, BigDecimal avg, BigDecimal se) {
    }

    /** 유저별 최고 달성률의 평균. 플레이어가 {@link #MIN_PLAYERS}명 미만이면 null. sum은 유저별 최고 달성률의 합이다. */
    public static BigDecimal average(BigDecimal sum, int players) {
        if (players < MIN_PLAYERS) {
            return null;
        }
        return sum.divide(BigDecimal.valueOf(players), SCALE, RoundingMode.HALF_UP);
    }

    /** 유저별 최고 달성률의 중앙값. 짝수 명이면 가운데 두 값의 평균. 플레이어가 {@link #MIN_PLAYERS}명 미만이면 null. */
    public static BigDecimal median(List<BigDecimal> bestRates) {
        if (bestRates.size() < MIN_PLAYERS) {
            return null;
        }
        List<BigDecimal> sorted = bestRates.stream().sorted().toList();
        int n = sorted.size();
        if (n % 2 == 1) {
            return sorted.get(n / 2).setScale(SCALE, RoundingMode.HALF_UP);
        }
        return sorted.get(n / 2 - 1).add(sorted.get(n / 2)).divide(BigDecimal.valueOf(2), SCALE, RoundingMode.HALF_UP);
    }

    /**
     * 폴더 평균: 같은 폴더의 "다른" 채보들의 평균을 다시 평균(채보마다 같은 비중). 보고 있는 채보(selfId)와 표본 부족 채보는 뺀다.
     * 남은 채보가 {@link #MIN_FOLDER_CHARTS}개 미만이면 null. selfId가 null이면 아무도 빼지 않는다(폴더 곡선용).
     */
    public static BigDecimal folderAverage(Long selfId, List<ChartAvg> sameFolder) {
        List<BigDecimal> others = sameFolder.stream()
                .filter(c -> !c.chartId().equals(selfId) && c.avg() != null)
                .map(ChartAvg::avg)
                .toList();
        if (others.size() < MIN_FOLDER_CHARTS) {
            return null;
        }
        return others.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(others.size()), SCALE, RoundingMode.HALF_UP);
    }

    /**
     * 편차(D121)의 폴더 비교: 같은 폴더(sameFolder)에서 basis에 맞는 "다른" 채보들(self와 표본 부족 채보는 뺀다)의 평균값을 다시 평균한다(채보마다 같은 비중).
     * basis=ALL은 폴더 전체, PATTERN은 self와 같은 속성, PART는 self와 같은 파트만 남긴다.
     * 폴더 SE = 비교 채보 평균값들의 표본 SD ÷ √(비교 채보 수). 비교 채보가 {@link #MIN_FOLDER_CHARTS}개 미만이면 평균·SE 모두 null이다.
     */
    public static FolderCompare folderCompare(Long selfId, String selfPart, String selfPattern, CompareBasis basis, List<CompareChart> sameFolder) {
        List<BigDecimal> others = sameFolder.stream()
                .filter(c -> !c.chartId().equals(selfId) && c.avg() != null)
                .filter(c -> switch (basis) {
                    case ALL -> true;
                    case PATTERN -> selfPattern != null && selfPattern.equals(c.pattern());
                    case PART -> selfPart != null && selfPart.equals(c.part());
                })
                .map(CompareChart::avg)
                .toList();
        if (others.size() < MIN_FOLDER_CHARTS) {
            return new FolderCompare(others.size(), null, null);
        }
        BigDecimal avg = others.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(others.size()), SCALE, RoundingMode.HALF_UP);
        BigDecimal sd = sampleSd(others);
        BigDecimal se = sd.divide(sqrt(BigDecimal.valueOf(others.size())), SCALE, RoundingMode.HALF_UP);
        return new FolderCompare(others.size(), avg, se);
    }

    /** 표본 표준편차(n-1로 나눈다). 값이 2개 미만이면 null. 평균을 먼저 내고 편차 제곱을 더하는 방식이라 합·제곱합 방식보다 오차가 작다. */
    public static BigDecimal sampleSd(List<BigDecimal> values) {
        int n = values.size();
        if (n < 2) {
            return null;
        }
        BigDecimal mean = values.stream().reduce(BigDecimal.ZERO, BigDecimal::add).divide(BigDecimal.valueOf(n), 20, RoundingMode.HALF_UP);
        BigDecimal squares = values.stream().map(v -> v.subtract(mean).pow(2)).reduce(BigDecimal.ZERO, BigDecimal::add);
        return sqrt(squares.divide(BigDecimal.valueOf(n - 1L), 20, RoundingMode.HALF_UP)).setScale(SCALE, RoundingMode.HALF_UP);
    }

    /**
     * 곡 SE = 유저별 최고 달성률의 표본 SD ÷ √n. 플레이어가 {@link #MIN_PLAYERS}명 미만이면 null.
     * 유저 목록을 따로 읽지 않으려고 쿼리가 준 합(sum)과 제곱합(sumSq)에서 낸다: 분산 = (제곱합 − 합²/n) / (n−1). DECIMAL 합이라 정확한 수로 계산하고,
     * 부동소수 오차로 -0.0000001 같은 값이 나오지 않게 0 미만이면 0으로 맞춘다.
     */
    public static BigDecimal songSe(BigDecimal sum, BigDecimal sumSq, int players) {
        if (players < MIN_PLAYERS || sum == null || sumSq == null) {
            return null;
        }
        BigDecimal n = BigDecimal.valueOf(players);
        BigDecimal variance = sumSq.subtract(sum.multiply(sum).divide(n, 20, RoundingMode.HALF_UP))
                .divide(BigDecimal.valueOf(players - 1L), 20, RoundingMode.HALF_UP).max(BigDecimal.ZERO);
        return sqrt(variance).divide(sqrt(n), SCALE, RoundingMode.HALF_UP);
    }

    /** 사분위: Q1(아래쪽 25%)·Q3(위쪽 25%). */
    public record Quartiles(BigDecimal q1, BigDecimal q3) {
    }

    /**
     * 유저별 최고 달성률의 사분위(D123). 가운데 값을 뺀 아래·위 절반의 중앙값을 쓴다(Tukey 방식, 보간 없음).
     * 홀수 n은 가운데 값을 양쪽 절반에서 뺀다. 예: [90,92,94,96,98] → 중앙 94, 아래 [90,92]의 중앙 91 = Q1, 위 [96,98]의 중앙 97 = Q3.
     * 짝수 n은 반으로 가른다. 예: [88,90,92,94,96,98] → Q1 = [88,90,92]의 중앙 90, Q3 = [94,96,98]의 중앙 96.
     * 플레이어가 {@link #MIN_QUARTILE_PLAYERS}명 미만이면 null이다.
     */
    public static Quartiles quartiles(List<BigDecimal> bestRates) {
        int n = bestRates.size();
        if (n < MIN_QUARTILE_PLAYERS) {
            return null;
        }
        List<BigDecimal> sorted = bestRates.stream().sorted().toList();
        int half = n / 2;   // 홀수 n이면 가운데 값(인덱스 half)은 양쪽에서 빠진다
        List<BigDecimal> lower = sorted.subList(0, half);
        List<BigDecimal> upper = sorted.subList(n - half, n);
        return new Quartiles(medianOf(lower), medianOf(upper));
    }

    /** 3명 미만 기준 없이 값 목록의 가운데 값(비어 있지 않은 목록용). */
    private static BigDecimal medianOf(List<BigDecimal> sorted) {
        int n = sorted.size();
        if (n % 2 == 1) {
            return sorted.get(n / 2).setScale(SCALE, RoundingMode.HALF_UP);
        }
        return sorted.get(n / 2 - 1).add(sorted.get(n / 2)).divide(BigDecimal.valueOf(2), SCALE, RoundingMode.HALF_UP);
    }

    /**
     * 히스토그램 구간별 개수(D123): {@link RateBin} 순서(80 미만, S, S+, SS, MAX)로 센다. 플레이어가 {@link #MIN_PLAYERS}명 미만이면 null.
     * 개수만 만들고 개별 값은 어디에도 남기지 않는다.
     */
    public static int[] binCounts(List<BigDecimal> bestRates) {
        if (bestRates.size() < MIN_PLAYERS) {
            return null;
        }
        int[] counts = new int[RateBin.values().length];
        for (BigDecimal rate : bestRates) {
            counts[RateBin.of(rate).ordinal()]++;
        }
        return counts;
    }

    /** 미정 곡의 "같은 레벨 서열표 확정 채보" 기준 난이도 요약(D123). 개수·최소·중앙·최대. 평균 환산·추천값은 만들지 않는다. */
    public record LevelPeerStats(int count, BigDecimal min, BigDecimal median, BigDecimal max) {
    }

    /** 같은 레벨 확정 채보가 3개({@link #MIN_FOLDER_CHARTS}) 미만이면 null. */
    public static LevelPeerStats levelPeers(List<BigDecimal> tiers) {
        if (tiers.size() < MIN_FOLDER_CHARTS) {
            return null;
        }
        List<BigDecimal> sorted = tiers.stream().sorted().toList();
        return new LevelPeerStats(sorted.size(), sorted.get(0), medianOf(sorted), sorted.get(sorted.size() - 1));
    }

    /** 편차 오차폭 = √(곡 SE² + 폴더 SE²). 둘 중 하나라도 null이면 null. */
    public static BigDecimal deviationSe(BigDecimal songSe, BigDecimal folderSe) {
        if (songSe == null || folderSe == null) {
            return null;
        }
        return sqrt(songSe.pow(2).add(folderSe.pow(2))).setScale(SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal sqrt(BigDecimal value) {
        return value.signum() == 0 ? BigDecimal.ZERO : value.sqrt(SQRT);
    }

    /** 편차 = 곡 평균 - 폴더 평균(달성률 %p). 어느 한쪽이 없으면 null. */
    public static BigDecimal deviation(BigDecimal avg, BigDecimal folderAvg) {
        if (avg == null || folderAvg == null) {
            return null;
        }
        return avg.subtract(folderAvg);
    }

    /**
     * 폴더 곡선: 기준 난이도(0.1 단위)별 곡 수·평균·이전 폴더 대비 증감. 기준 난이도 오름차순.
     * 표본 부족 폴더(avg가 null)는 선에서 건너뛴다: 증감은 "이전에 표본이 충분했던 폴더"와 비교한다.
     *
     * @param chartCounts 폴더별 서열표 채보 수(기록이 없는 채보도 센다)
     * @param charts      기록이 있는 채보들의 평균(기준 난이도가 있는 것만)
     */
    public static List<FolderStat> folderCurve(Map<BigDecimal, Integer> chartCounts, List<ChartAvg> charts) {
        Map<BigDecimal, List<ChartAvg>> byTier = new TreeMap<>();
        chartCounts.keySet().forEach(tier -> byTier.put(tier.setScale(1, RoundingMode.UNNECESSARY), new ArrayList<>()));
        for (ChartAvg chart : charts) {
            byTier.computeIfAbsent(chart.tier().setScale(1, RoundingMode.UNNECESSARY), k -> new ArrayList<>()).add(chart);
        }
        List<FolderStat> result = new ArrayList<>();
        BigDecimal previous = null;
        for (Map.Entry<BigDecimal, List<ChartAvg>> folder : byTier.entrySet()) {
            int sampled = (int) folder.getValue().stream().filter(c -> c.avg() != null).count();
            BigDecimal avg = folderAverage(null, folder.getValue());
            int total = chartCounts.entrySet().stream()
                    .filter(e -> e.getKey().compareTo(folder.getKey()) == 0)
                    .mapToInt(Map.Entry::getValue).findFirst().orElse(sampled);
            BigDecimal delta = avg != null && previous != null ? avg.subtract(previous) : null;
            if (avg != null) {
                previous = avg;
            }
            result.add(new FolderStat(folder.getKey(), Math.max(total, sampled), sampled, avg, delta));
        }
        return result;
    }

    /** 화면용: 소수 둘째 자리까지 반올림(HALF_UP). null은 그대로 null. */
    public static BigDecimal display(BigDecimal exact) {
        return exact == null ? null : exact.setScale(2, RoundingMode.HALF_UP);
    }
}
