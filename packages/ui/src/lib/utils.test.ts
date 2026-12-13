import { expect, it } from "vitest";
import { cn } from "./utils";

it("调用方可以覆盖主题圆角", () => {
  expect(cn("rounded-full", "rounded-[3px]")).toBe("rounded-[3px]");
  expect(cn("rounded-sm", "rounded-full")).toBe("rounded-full");
});

it("主题字号可以互相覆盖，同时保留按钮的文字颜色和显式字重", () => {
  expect(cn("text-primary-foreground font-semibold text-sm", "text-xxs")).toBe(
    "text-primary-foreground font-semibold text-xxs",
  );
  expect(cn("text-xs text-foreground", "text-md")).toBe("text-foreground text-md");
  expect(cn("text-xxs text-control", "text-xs")).toBe("text-control text-xs");
});

it("调用方可以覆盖过渡时长和主题缓动曲线", () => {
  expect(cn("duration-170 ease-standard", "duration-420 ease-spring")).toBe(
    "duration-420 ease-spring",
  );
});
