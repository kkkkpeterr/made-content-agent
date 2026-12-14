/** 1단계는 외부 호출 0건. fixture만 읽는다. */
export async function loadFixture() {
  return fetch('./fixtures/workspace.demo.json', { cache: 'no-store' }).then((r) => r.json());
}
