export function getPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function setPreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 禁止本地存储时，选择仍在当前阅读期间生效。
  }
}
