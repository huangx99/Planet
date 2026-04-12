import { createPRNG, pick, randomInt } from "../../core/random.js";

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

const ERA_NAMES = ["晨星纪", "曙光纪", "深空纪", "寂潮纪", "环辉纪", "远望纪", "霜晖纪", "双曜纪"];
const OBSERVATORY_NAMES = ["轨道观测窗", "黄道测站", "拉格朗日中继", "日冕视界", "恒星风象限", "深空巡天阵列"];
const ORBIT_MARKERS = ["近日点前", "近日点后", "上升交点", "远日点前", "远日点后", "轨道平稳窗"];

function pad2(value) {
  return String(value).padStart(2, "0");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatEpoch(eraName, totalDays) {
  const epochYear = 1800 + Math.floor(totalDays / 420);
  const epochDay = (totalDays % 420) + 1;
  return `${eraName} 纪年 ${epochYear} / 星历日 ${String(epochDay).padStart(3, "0")}`;
}

function orbitMarkerFromPhase(orbitPhase) {
  const normalizedPhase = (((orbitPhase ?? 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return ORBIT_MARKERS[Math.min(ORBIT_MARKERS.length - 1, Math.floor((normalizedPhase / (Math.PI * 2)) * ORBIT_MARKERS.length))];
}

export function createAstronomicalClockState(system, planet) {
  const rand = createPRNG(`astronomical-clock:${system.inputSeed}:${planet.name}`);
  const eraName = pick(rand, ERA_NAMES);
  const observatoryName = pick(rand, OBSERVATORY_NAMES);
  const baseTotalDays = randomInt(rand, 1800, 9000);
  const baseMinutes = randomInt(rand, 0, MINUTES_PER_DAY);
  const rotationHours = clamp(Math.abs(planet.rotationHours || 24), 6, 4000);
  const cycleSeconds = clamp(16 + Math.log2(rotationHours + 1) * 5, 22, 75);
  const astroMinutesPerSecond = (rotationHours * MINUTES_PER_HOUR) / cycleSeconds;
  const orbitPhase = (((planet.orbitPhase ?? 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const orbitPercent = Math.round((orbitPhase / (Math.PI * 2)) * 1000) / 10;

  return {
    eraName,
    observatoryName,
    baseTotalDays,
    baseMinutes,
    astroMinutesPerSecond,
    cycleSeconds,
    rotationHours,
    orbitMarker: orbitMarkerFromPhase(planet.orbitPhase),
    orbitPercent,
  };
}

export function formatAstronomicalClock(clockState, planet, elapsedSeconds = 0) {
  const advancedMinutes = Math.floor(clockState.baseMinutes + elapsedSeconds * clockState.astroMinutesPerSecond);
  const overflowDays = Math.floor(advancedMinutes / MINUTES_PER_DAY);
  const totalMinutes = ((advancedMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hour = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const minute = totalMinutes % MINUTES_PER_HOUR;
  const epoch = formatEpoch(clockState.eraName, clockState.baseTotalDays + overflowDays);

  return {
    epoch,
    stellarTime: `地方恒星时 ${pad2(hour)}:${pad2(minute)}`,
    detail: `${planet.name} ${clockState.orbitMarker} ${clockState.orbitPercent}%`,
    annotation: `${clockState.observatoryName} · 1昼夜≈${clockState.cycleSeconds.toFixed(0)}秒`,
    epochTooltip:
      `纪年数字表示当前观测纪元中的第几年；“星历日”表示该纪年中的第几天。` +
      ` 这里不是现实时间，而是按当前观察星球的自转周期压缩后的宏观天文时间。`,
    stellarTimeTooltip:
      `地方恒星时表示当前观察星球相对恒星的本地时间。它会比现实秒表快得多，方便宏观观察昼夜与轨道节律。`,
    detailTooltip: `${planet.name} ${clockState.orbitMarker} ${clockState.orbitPercent}% 表示当前已走过本轮公转的大致百分比与轨道位置。`,
    annotationTooltip: `${clockState.observatoryName} 为本局观测站代号；1昼夜≈${clockState.cycleSeconds.toFixed(0)}秒 表示该星球一个自转周期在界面里的压缩时长。`,
  };
}
