import { buildMapping, detectKind, parseCSV } from '../domain/import.js';

/** 우동이 export(JSON/CSV)를 같은 엔벌로프로 맞춘다. 1단계는 로컬 파일만 읽는다. */
export async function readUdongFile(file) {
  const text = await file.text();
  if (/\.json$/i.test(file.name)) {
    const parsed = JSON.parse(text);
    return { kind: 'json', envelope: parsed, text, fileName: file.name };
  }
  const { headers, rows } = parseCSV(text);
  const kind = detectKind(headers);
  const { mapping, unknown } = buildMapping(headers, kind);
  return { kind, headers, rows, mapping, unknown, text, fileName: file.name };
}

export const UDONG_NOTES = [
  '우동이가 준 파일은 imports/udong-* 로만 취급하고, 원본 지표·발행 시각은 이 앱에서 고치지 않습니다.',
  '같은 batchId는 다시 적용하지 않습니다.',
];
