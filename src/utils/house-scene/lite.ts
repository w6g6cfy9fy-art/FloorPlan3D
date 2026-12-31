/** Tryb lekki dla słabych paneli ściennych. Ustawiany osobno na każdym urządzeniu, działa po przeładowaniu strony. */
const KEY = "floorplan3d.lite"

export const LITE = (() => {
  try { return localStorage.getItem(KEY) === "on" } catch { return false }
})()

export function toggleLite() {
  try { localStorage.setItem(KEY, LITE ? "off" : "on") } catch { return }
  location.reload()
}
