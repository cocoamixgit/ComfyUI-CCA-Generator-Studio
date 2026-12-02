import os
import shutil
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ON = os.path.isfile(os.path.join(ROOT, "debug"))
SESSION = str(int(time.time() * 1000)) if ON else ""
_fresh = False

if ON:
    print("[CCA Generator] Debug mode (debug file found): starting with empty settings in user/default/cca_generator_debug.")


def user_dir(base):
    global _fresh
    if not ON:
        return os.path.join(base, "default", "cca_generator")
    d = os.path.join(base, "default", "cca_generator_debug")
    if not _fresh:
        _fresh = True
        shutil.rmtree(d, ignore_errors=True)
    return d


def browser_module():
    if not ON:
        return ("export const DEBUG = false;\n"
                "export const storageKeys = () => { const o = []; try { for (let i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); } catch { } return o; };\n")
    return """export const DEBUG = true;
const SESSION = "%s", P = "cca_", D = "ccadbg_", S = Storage.prototype, ls = window.localStorage;
const get = S.getItem, set = S.setItem, rem = S.removeItem, key = S.key;
const map = (st, k) => (st === ls && typeof k === "string" && k.startsWith(P) ? D + k.slice(P.length) : k);
if (!S.__ccaDbg) {
  S.__ccaDbg = true;
  S.getItem = function (k) { return get.call(this, map(this, k)); };
  S.setItem = function (k, v) { return set.call(this, map(this, k), v); };
  S.removeItem = function (k) { return rem.call(this, map(this, k)); };
  try {
    if (get.call(ls, D + "_session") !== SESSION) {
      const all = []; for (let i = 0; i < ls.length; i++) all.push(key.call(ls, i));
      for (const k of all) if (k && k.startsWith(D)) rem.call(ls, k);
      set.call(ls, D + "_session", SESSION);
    }
  } catch { }
  console.info("[CCA Generator] Debug mode: browser settings are kept separately and start empty.");
}
export const storageKeys = () => {
  const o = [];
  try { for (let i = 0; i < ls.length; i++) { const k = key.call(ls, i); if (!k || k === D + "_session") continue; if (k.startsWith(D)) o.push(P + k.slice(D.length)); else if (!k.startsWith(P)) o.push(k); } } catch { }
  return o;
};
""" % SESSION
