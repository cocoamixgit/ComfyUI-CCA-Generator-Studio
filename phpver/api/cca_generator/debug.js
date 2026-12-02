export const DEBUG = false;
export const storageKeys = () => { const o = []; try { for (let i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); } catch { } return o; };
