// 只观察一个节点。初次观察和布局变化可能在同一批到达，只用最后一条通知。
export function observeVisibility(element: Element, onChange: (visible: boolean) => void) {
  let active = true;
  const observer = new IntersectionObserver((entries) => {
    const latest = entries.at(-1);
    if (active && latest) {
      onChange(latest.isIntersecting);
    }
  });
  observer.observe(element);
  return () => {
    active = false;
    observer.disconnect();
  };
}
