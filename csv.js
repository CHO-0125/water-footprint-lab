// UTF-8 CSV. A quoted field may contain commas, newlines, or doubled quotes.
export function parseCSV(input) {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows = [];
  let fields = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;

  function finishField() {
    fields.push(field.trim());
    field = "";
    closedQuote = false;
  }
  function finishRow() {
    finishField();
    if (fields.some(value => value !== "")) rows.push(fields);
    fields = [];
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (char === ",") {
      finishField();
    } else if (char === "\n") {
      finishRow();
    } else if (closedQuote) {
      if (char.trim()) throw new Error("닫는 따옴표 뒤의 구분자를 확인해 주세요.");
    } else if (char === '"') {
      if (field.trim()) throw new Error("따옴표로 묶은 CSV 칸을 확인해 주세요.");
      field = "";
      quoted = true;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("CSV의 닫는 따옴표가 빠졌습니다.");
  finishRow();
  return rows;
}

export async function readTable(path, columns) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error("자료 파일을 열 수 없습니다 (HTTP " + response.status + ").");
  const [header, ...rows] = parseCSV(await response.text());
  if (!header || columns.some(name => !header.includes(name)) || new Set(header).size !== header.length) {
    throw new Error("CSV 머리글을 README의 예시와 대조해 주세요.");
  }
  if (!rows.length) throw new Error("CSV에 품목을 한 줄 이상 추가해 주세요.");
  return rows.map((cells, i) => {
    if (cells.length !== header.length) throw new Error("CSV 자료 " + (i + 1) + "번째 행의 열 수를 확인해 주세요.");
    return Object.fromEntries(header.map((key, j) => [key, cells[j]]));
  });
}

// Null represents a source that did not quantify this component. A numeric zero is valid.
export function coefficient(raw, label) {
  if (raw === "") return null;
  const value = Number(raw);
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(value) || value < 0) {
    throw new Error(label + "의 계수에는 0 이상의 숫자나 공란을 사용해 주세요.");
  }
  return value;
}
