type Notify = (entries: { isIntersecting: boolean }[]) => void;

// 保存回调，测试可以在断开观察后重放浏览器已排队的通知。
export function createIntersectionStub() {
  const watches: Notify[] = [];
  class Observer {
    constructor(notify: Notify) {
      watches.push(notify);
    }
    observe() {}
    disconnect() {}
  }
  return { Observer, watches };
}
