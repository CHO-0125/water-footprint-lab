import { readTable, coefficient } from "./csv.js";

const byId = id => document.getElementById(id);
const put = (id, text) => { byId(id).textContent = text; };
const litres = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("ko-KR", { maximumSignificantDigits: 15 });
const displayedProduct = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 12 });
const emptyValue = "—";
const components = [
  { key: "green", column: "녹색_L_kg" },
  { key: "blue", column: "청색_L_kg" },
  { key: "grey", column: "회색_L_kg" },
];
const foodColumns = ["품목명", "생산지역", ...components.map(c => c.column), "원문단위", "발표연도", "산정범위", "자료명", "표쪽", "출처URL"];
const productColumns = ["회사", "모델명", "인증연도", "기준단위", "인증값", "지표단위", "자료명", "출처URL", "수치표URL"];

const scenarioColumns = [
  "scenario",
  "direct_m3_day",
  "power_kwh_day",
  "water_l_kwh"
];

let foods = [];
let products = [];

function externalLink(id, url) {
  const anchor = byId(id);
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    anchor.href = parsed.href;
    anchor.hidden = false;
  } catch {
    anchor.removeAttribute("href");
    anchor.hidden = true;
  }
}

function setOptions(id, rows, label, first = 0) {
  const select = byId(id);
  select.replaceChildren(...rows.map((row, index) => new Option(label(row), String(index))));
  select.selectedIndex = Math.max(first, 0);
  select.disabled = false;
}

function inputError(id, messageId, message) {
  byId(id).setAttribute("aria-invalid", String(Boolean(message)));
  put(messageId, message);
}

function showFood() {
  const item = foods[byId("food-select").selectedIndex];
  if (!item) return;
  put("food-scope", item["산정범위"]);
  put("food-source-name", item["자료명"]);
  put("food-region-year", item["생산지역"] + " · " + item["발표연도"]);
  put("food-locator", item["원문단위"] + " · " + item["표쪽"]);
  externalLink("food-link", item["출처URL"]);

  const grams = byId("mass").valueAsNumber;
  const kg = grams / 1000;
  const validMass = Number.isFinite(grams) && grams >= 0;
  const hasBoth = item.green !== null && item.blue !== null;
  const subtotal = hasBoth ? kg * item.green + kg * item.blue : null;
  const overflow = validMass && (components.some(c => item[c.key] !== null && !Number.isFinite(kg * item[c.key]))
    || (hasBoth && !Number.isFinite(subtotal)));
  const valid = validMass && !overflow;
  inputError("mass", "mass-error", !validMass ? "0 이상의 조리 전 중량을 입력해 주세요." : overflow ? "계산 가능한 범위의 중량을 입력해 주세요." : "");

  const totalText = !valid ? emptyValue : hasBoth ? litres.format(subtotal) : "산정 불가";
  put("food-total", totalText);
  byId("food-total").classList.toggle("word", valid && !hasBoth);
  byId("food-total-unit").hidden = !valid || !hasBoth;

  for (const { key } of components) {
    const factor = item[key];
    const missing = factor === null;
    const result = !valid ? emptyValue : missing ? "미산정" : litres.format(kg * factor) + " L";
    put(key + "-result", result);
    byId(key + "-result").classList.toggle("missing", missing && valid);
    const expression = !valid ? emptyValue : missing ? "미산정" :
      precise.format(grams) + " g → " + precise.format(kg) + " kg × " + precise.format(factor) + " L/kg = " + result;
    put(key + "-equation", expression);
  }
  const showBar = valid && hasBoth && subtotal > 0;
  const greenPercent = showBar ? 100 * ((kg * item.green) / subtotal) : 0;
  byId("green-segment").style.width = greenPercent + "%";
  byId("blue-segment").style.width = (showBar ? 100 - greenPercent : 0) + "%";
}

function showProduct() {
  const item = products[byId("product-select").selectedIndex];
  if (!item) return;
  const basis = item["기준단위"];
  const unit = item["지표단위"];
  const factor = item.factor;
  const sourceValue = factor === null ? "미산정" : precise.format(factor) + " " + unit + "/" + basis;
  put("product-model", item["회사"] + " · " + item["모델명"]);
  put("product-source-name", item["자료명"]);
  put("product-year", item["인증연도"] + "년");
  put("product-factor", sourceValue);
  externalLink("product-link", item["출처URL"]);
  externalLink("product-table-link", item["수치표URL"]);

  const countable = basis === "개";
  const input = byId("quantity");
  input.disabled = !countable;
  const count = input.valueAsNumber;
  const valid = Number.isSafeInteger(count) && count >= 0;
  let totalText = emptyValue;
  let resultUnit = "";
  let expression = emptyValue;
  let message = "";
  if (!countable) {
    totalText = "자료 조회용";
    expression = "이 자료의 기준 단위는 ‘" + basis + "’입니다. 원문 인증값은 " + sourceValue + "입니다.";
  } else if (!valid) {
    message = "제품 수량은 0 이상의 정수로 입력해 주세요.";
  } else if (factor === null) {
    totalText = "미산정";
    expression = "원자료에 제품당 인증값이 없습니다.";
  } else if (!Number.isFinite(count * factor)) {
    message = "계산 가능한 범위의 수량을 입력해 주세요.";
  } else {
    totalText = displayedProduct.format(count * factor);
    resultUnit = unit;
    expression = item["인증연도"] + "년 인증값 " + sourceValue + " × " + precise.format(count) + "개";
  }
  put("product-total", totalText);
  byId("product-total").classList.toggle("word", !countable || totalText === "미산정");
  put("product-total-unit", resultUnit);
  put("product-equation", expression);
  inputError("quantity", "quantity-error", message);
}

async function loadFoods() {
  try {
    const raw = await readTable("./data/foods.csv", foodColumns);
    const names = new Map();
    foods = raw.map(row => {
      names.set(row["품목명"], (names.get(row["품목명"]) ?? 0) + 1);
      const item = { ...row };
      for (const { key, column } of components) item[key] = coefficient(row[column], row["품목명"] + " " + column);
      return item;
    });
    setOptions("food-select", foods, row => names.get(row["품목명"]) === 1 ? row["품목명"] :
      [row["품목명"], row["자료명"], row["발표연도"], row["생산지역"]].join(" · "),
      foods.findIndex(row => row["품목명"] === "무"));
    showFood();
    byId("food-load").hidden = true;
  } catch (error) {
    put("food-load", "식재료 CSV를 읽지 못했습니다. " + error.message);
  }
}

async function loadProducts() {
  try {
    const raw = await readTable("./data/products.csv", productColumns);
    products = raw.map(row => ({ ...row, factor: coefficient(row["인증값"], row["모델명"]) }));
    setOptions("product-select", products, row => row["회사"] + " · " + row["모델명"]);
    showProduct();
    byId("product-load").hidden = true;
  } catch (error) {
    put("product-load", "제품 CSV를 읽지 못했습니다. " + error.message);
  }
}

// 1. 시나리오 입력값 검증
function scenarioNumber(raw, label) {
  if (raw == null || raw.trim() === "") {
    throw new Error(label + "에 빈칸이 있습니다.");
  }

  const value = coefficient(raw.trim(), label);

  if (value === null || !Number.isFinite(value) || value < 0) {
    throw new Error(label + "에는 0 이상의 숫자를 입력해 주세요.");
  }

  return value;
}


// 2. 시나리오 결과 표 출력
function showScenarios(rows) {
  const tbody = byId("scenario-body");

  tbody.replaceChildren();

  for (const row of rows) {
    const tr = document.createElement("tr");

    const values = [
      row.scenario,
      precise.format(row.D),
      precise.format(row.I),
      precise.format(row.T)
    ];

    values.forEach((value, index) => {
      const td = document.createElement("td");

      td.textContent = value;
      td.style.padding = "8px";
      td.style.textAlign = index === 0 ? "left" : "right";

      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  }

  drawScenarioChart(rows);
}


// 3. SVG 누적 막대그래프 출력
function drawScenarioChart(rows) {
  const svg = byId("scenario-chart");
  const ns = "http://www.w3.org/2000/svg";

  svg.replaceChildren();

  const width = 600;
  const height = 340;

  const left = 65;
  const right = 20;
  const top = 35;
  const bottom = 65;

  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const baseY = top + plotHeight;

  const maxTotal = Math.max(...rows.map(row => row.T));

  // 모든 소비량이 0이어도 계산 가능하도록 설정
  const maxY = maxTotal > 0 ? maxTotal : 1;

  const scaleY = value =>
    baseY - (value / maxY) * plotHeight;

  const slotWidth = plotWidth / rows.length;
  const barWidth = Math.min(90, slotWidth * 0.55);

  // SVG 요소 생성 함수
  function add(tag, attrs, text) {
    const element = document.createElementNS(ns, tag);

    for (const [key, value] of Object.entries(attrs)) {
      element.setAttribute(key, String(value));
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    svg.appendChild(element);
    return element;
  }

  // 세로축 단위
  add("text", {
    x: 10,
    y: 18,
    fill: "currentColor",
    "font-size": 13
  }, "m³/일");

  // 눈금 및 가로 격자선
  for (let i = 0; i <= 5; i++) {
    const value = maxY * (i / 5);
    const y = scaleY(value);

    add("line", {
      x1: left,
      y1: y,
      x2: width - right,
      y2: y,
      stroke: "currentColor",
      "stroke-opacity": 0.15
    });

    add("text", {
      x: left - 10,
      y: y + 4,
      fill: "currentColor",
      "font-size": 12,
      "text-anchor": "end"
    }, precise.format(value));
  }

  // 세로축
  add("line", {
    x1: left,
    y1: top,
    x2: left,
    y2: baseY,
    stroke: "currentColor"
  });

  // 가로축
  add("line", {
    x1: left,
    y1: baseY,
    x2: width - right,
    y2: baseY,
    stroke: "currentColor"
  });

  // 시나리오별 누적 막대
  rows.forEach((row, index) => {
    const centerX =
      left + slotWidth * (index + 0.5);

    const x = centerX - barWidth / 2;

    const directHeight =
      (row.D / maxY) * plotHeight;

    const indirectHeight =
      (row.I / maxY) * plotHeight;

    // 직접 소비 D: 아래쪽 막대
    add("rect", {
      x: x,
      y: scaleY(row.D),
      width: barWidth,
      height: directHeight,
      fill: "#327bb5"
    });

    // 간접 소비 I: 위쪽 막대
    add("rect", {
      x: x,
      y: scaleY(row.T),
      width: barWidth,
      height: indirectHeight,
      fill: "#369c80"
    });

    // 직접 소비량 숫자
    if (directHeight >= 22) {
      add("text", {
        x: centerX,
        y: baseY - directHeight / 2 + 4,
        fill: "white",
        "font-size": 13,
        "text-anchor": "middle"
      }, precise.format(row.D));
    }

    // 간접 소비량 숫자
    if (indirectHeight >= 22) {
      add("text", {
        x: centerX,
        y: scaleY(row.T) + indirectHeight / 2 + 4,
        fill: "white",
        "font-size": 13,
        "text-anchor": "middle"
      }, precise.format(row.I));
    }

    // 막대 위 총 소비량 T
    add("text", {
      x: centerX,
      y: scaleY(row.T) - 8,
      fill: "currentColor",
      "font-size": 14,
      "font-weight": "bold",
      "text-anchor": "middle"
    }, precise.format(row.T));

    // 가로축 시나리오 이름
    add("text", {
      x: centerX,
      y: baseY + 22,
      fill: "currentColor",
      "font-size": 12,
      "text-anchor": "middle"
    }, row.scenario);
  });
}


// 4. CSV 불러오기 및 물 소비량 계산
async function loadScenarios() {
  byId("scenario-results").hidden = true;
  byId("scenario-load").hidden = false;

  put("scenario-load", "시나리오 자료를 불러오는 중입니다.");

  try {
    const raw = await readTable(
      "./data/scenarios.csv",
      scenarioColumns
    );

    const rows = raw.map((row, index) => {
      const label = "시나리오 " + (index + 1) + "행";
      const scenario = row.scenario.trim();

      if (scenario === "") {
        throw new Error(label + "의 이름이 비어 있습니다.");
      }

      const D = scenarioNumber(
        row.direct_m3_day,
        label + " 직접 소비량"
      );

      const E = scenarioNumber(
        row.power_kwh_day,
        label + " 구매 전력량"
      );

      const c = scenarioNumber(
        row.water_l_kwh,
        label + " 전력 물 소비계수"
      );

      // 간접 소비량 (m³/일)
      const I = E * c / 1000;

      // 총 소비량 (m³/일)
      const T = D + I;

      if (!Number.isFinite(I) || !Number.isFinite(T)) {
        throw new Error(label + "의 계산 범위를 초과했습니다.");
      }

      return {
        scenario,
        D,
        E,
        c,
        I,
        T
      };
    });

    showScenarios(rows);

    byId("scenario-results").hidden = false;
    byId("scenario-load").hidden = true;

  } catch (error) {
    byId("scenario-body").replaceChildren();
    byId("scenario-chart").replaceChildren();

    byId("scenario-results").hidden = true;
    byId("scenario-load").hidden = false;

    put(
      "scenario-load",
      "시나리오 입력 오류: " + error.message
    );
  }
}


const tabs = [byId("tab-food"), byId("tab-industry")];
function activate(index) {
  tabs.forEach((tab, i) => {
    const active = i === index;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute("aria-controls")).hidden = !active;
  });
  put("intro", index === 0 ? "식재료의 중량을 바꾸며 국내 재배 단계에서 소비된 물의 양을 살펴보세요." :
    "제품 수량에 해당하는 인증값을 구하고, 국내 사업장 전체의 연간 물수지를 검산해 보세요.");
}
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => activate(i));
  tab.addEventListener("keydown", event => {
    const target = { ArrowRight: 1 - i, ArrowLeft: 1 - i, Home: 0, End: 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    activate(target);
    tabs[target].focus();
  });
});

function resetFeedback() {
  put("balance-feedback", "");
  byId("balance-guess").removeAttribute("aria-invalid");
}
byId("balance-guess").addEventListener("input", resetFeedback);
byId("balance-form").addEventListener("submit", event => {
  event.preventDefault();
  const value = byId("balance-guess").value.trim();
  const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value);
  const readValue = id => Number(byId(id).textContent.replaceAll(",", ""));
  const withdrawal = readValue("withdrawn");
  const discharge = readValue("discharged");
  const difference = withdrawal - discharge;
  const correct = valid && Number(value.replaceAll(",", "")) === difference;
  const equation = precise.format(withdrawal) + " − " + precise.format(discharge) + " = " + precise.format(difference) + "천 m³/년";
  const matchesReport = difference === readValue("reported-consumption");
  const message = !valid ? "0 이상의 소비량을 숫자로 입력해 주세요." : correct ?
    equation + "입니다. " + (matchesReport ? "공시 소비량과 일치합니다." : "공시 소비량과 차이가 있습니다.") :
    "공시 소비량과 다릅니다. 단위를 유지한 채 취수량에서 방류량을 빼 보세요.";
  byId("balance-feedback").dataset.state = correct ? "success" : "error";
  byId("balance-guess").setAttribute("aria-invalid", String(!valid));
  put("balance-feedback", message);
});
byId("food-select").addEventListener("change", showFood);
byId("mass").addEventListener("input", showFood);
byId("product-select").addEventListener("change", showProduct);
byId("quantity").addEventListener("input", showProduct);
loadFoods();
loadProducts();
loadScenarios();
