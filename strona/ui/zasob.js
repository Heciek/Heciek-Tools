// Adres pliku należącego do strony. W wersji z jednego pliku HTML wszystko jest w środku, więc adres powstaje z zapisanej treści.
const wzete = {};
export function zasob(n) {
  const e = document.getElementById('z:' + n);
  if (!e) return new URL(n, document.baseURI).href;
  return (wzete[n] ||= URL.createObjectURL(new Blob([Uint8Array.from(atob(e.textContent), (c) => c.charCodeAt(0))], { type: e.dataset.typ })));
}
// Ze strony otwartej z dysku robotnik nie wczyta modułu spod adresu blob:, a spod data: już tak.
export function modul(n) {
  const e = document.getElementById('z:' + n);
  return e ? 'data:text/javascript;base64,' + e.textContent : zasob(n);
}
