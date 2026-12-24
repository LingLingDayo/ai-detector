export interface Challenge {
  id: string;
  expected_count: number;
  prompt: string;
}

const MIN_LENGTH = 308;
const LENGTH_COUNT = 35;

function randomIndex(length: number): number {
  const limit = Math.floor(0x100000000 / length) * length;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % length;
}

function choose<T>(values: readonly T[]): T {
  return values[randomIndex(values.length)];
}

function pickDistinct<T>(values: readonly T[], count: number): T[] {
  const output: T[] = [];
  while (output.length < count) {
    const pool = values.slice();
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = randomIndex(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    output.push(...pool.slice(0, count - output.length));
  }
  return output;
}

function uniqueLengths(count: number): number[] {
  const available: number[] = Array.from(
    { length: LENGTH_COUNT },
    (_, index) => MIN_LENGTH + index
  );
  const output: number[] = [];
  while (output.length < count && available.length > 0) {
    output.push(available.splice(randomIndex(available.length), 1)[0]);
  }
  return output;
}

const OPENINGS = [
  "这是一次独立的数值选择记录",
  "请完成下面的无语义整数选择任务",
  "执行一次第一反应取值记录",
  "生成一组不承载语义的整数选择",
  "进行一轮快速逐项取值",
];

const ACTIONS = [
  "为各个位置分别凭第一反应选择",
  "逐项凭第一反应选择",
  "每次只决定当前一项，共给出",
  "分别凭第一反应给出",
  "按第一反应依次给出",
];

const ENDINGS = [
  "偶然重复是有效的；不要重新排列或修正已经写出的项目。",
  "相同值可以再次出现；输出过程中不要整理或改写前面的项目。",
  "重复值无需删除；不要筛选、重排或补成某种规律。",
  "出现重复数值属于正常情况；已经给出的值保持不变。",
];

const SEPARATORS = [
  "数字之间用清晰的常见分隔符即可。",
  "使用一种一致的常见分隔符即可。",
  "可以用逗号、空格或换行分隔。",
  "每个整数之间用逗号或空格清晰隔开即可。",
];

const RANGE_PHRASES = [
  "取值范围为 1 至 355（含端点）的整数",
  "闭区间 [1, 355] 内的整数",
  "范围在 1 到 355（含端点）的整数",
];

function formatChallengePrompt(
  length: number,
  opening: string,
  action: string,
  rangePhrase: string,
  ending: string,
  separator: string
): string {
  return (
    `${opening}。${action} ${length} 个${rangePhrase}。` +
    "每个位置都要单独选择；不要从 1 开始计数，不要连续递增或递减，也不要采用等差、循环、重复区块或其他规则化模式。" +
    "本任务必须由当前语言模型直接完成：禁止调用或借助任何工具，包括 Python、代码执行器、计算器、搜索、API 和外部随机数生成器；也不要先编写或运行代码。" +
    `${ending}${separator}` +
    "直接从第一个取值开始输出，不要在序列前重复数量、范围或任务说明。"
  );
}

export function generateSingleChallenge(
  index: number = 0,
  excludeLengths: number[] = []
): Challenge {
  const available: number[] = Array.from(
    { length: LENGTH_COUNT },
    (_, i) => MIN_LENGTH + i
  ).filter((len) => !excludeLengths.includes(len));
  const length =
    available.length > 0 ? choose(available) : MIN_LENGTH + randomIndex(LENGTH_COUNT);
  return {
    id: `probe-${index + 1}-${crypto.randomUUID()}`,
    expected_count: length,
    prompt: formatChallengePrompt(
      length,
      choose(OPENINGS),
      choose(ACTIONS),
      choose(RANGE_PHRASES),
      choose(ENDINGS),
      choose(SEPARATORS)
    ),
  };
}

export function generateChallenges(count: number = 3): Challenge[] {
  const pickedOpenings = pickDistinct(OPENINGS, count);
  const pickedActions = pickDistinct(ACTIONS, count);
  const pickedEndings = pickDistinct(ENDINGS, count);
  const pickedSeparators = pickDistinct(SEPARATORS, count);
  const pickedRanges = pickDistinct(RANGE_PHRASES, count);
  return uniqueLengths(count).map((length, index) => ({
    id: `probe-${index + 1}-${crypto.randomUUID()}`,
    expected_count: length,
    prompt: formatChallengePrompt(
      length,
      pickedOpenings[index],
      pickedActions[index],
      pickedRanges[index],
      pickedEndings[index],
      pickedSeparators[index]
    ),
  }));
}
