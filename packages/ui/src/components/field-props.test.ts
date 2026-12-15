import type { ComponentProps } from "react";
import { expectTypeOf, it } from "vitest";
import type { Checkbox } from "./checkbox";
import type { Dialog, DialogDescription, DialogTitle } from "./dialog";
import type { Input } from "./input";
import type { Radio } from "./radio";
import type { Segments } from "./segments";
import type { Select } from "./select";
import type { Tabs, TabsContent, TabsList } from "./tabs";
import type { Textarea } from "./textarea";

it("受控值与非受控初值互斥", () => {
  type Text = { value: string; defaultValue: string; onChange: () => void };
  type Choice = { checked: boolean; defaultChecked: boolean; onChange: () => void };
  type Selection = { value: string; defaultValue: string; onValueChange: () => void };
  type Toggle = { children: string; open: boolean; defaultOpen: boolean; onOpenChange: () => void };

  expectTypeOf<Text>().not.toExtend<ComponentProps<typeof Input>>();
  expectTypeOf<Text>().not.toExtend<ComponentProps<typeof Textarea>>();
  expectTypeOf<Text>().not.toExtend<ComponentProps<typeof Select>>();
  expectTypeOf<Choice>().not.toExtend<ComponentProps<typeof Checkbox>>();
  expectTypeOf<Choice>().not.toExtend<ComponentProps<typeof Radio>>();
  expectTypeOf<Selection>().not.toExtend<ComponentProps<typeof Segments>>();
  expectTypeOf<Selection>().not.toExtend<ComponentProps<typeof Tabs>>();
  expectTypeOf<Toggle>().not.toExtend<ComponentProps<typeof Dialog>>();
});

it("可编辑的受控字段必须接收变更回调，禁用或只读字段可以省略", () => {
  expectTypeOf<{ value: string }>().not.toExtend<ComponentProps<typeof Input>>();
  expectTypeOf<{ value: string }>().not.toExtend<ComponentProps<typeof Textarea>>();
  expectTypeOf<{ value: string }>().not.toExtend<ComponentProps<typeof Select>>();
  expectTypeOf<{ checked: boolean }>().not.toExtend<ComponentProps<typeof Checkbox>>();
  expectTypeOf<{ checked: boolean }>().not.toExtend<ComponentProps<typeof Radio>>();
  expectTypeOf<{ value: string }>().not.toExtend<ComponentProps<typeof Segments>>();
  expectTypeOf<{ value: string }>().not.toExtend<ComponentProps<typeof Tabs>>();
  expectTypeOf<{ children: string; open: boolean }>().not.toExtend<ComponentProps<typeof Dialog>>();
  expectTypeOf<{ value: string; readOnly: true }>().toExtend<ComponentProps<typeof Input>>();
  expectTypeOf<{ checked: boolean; disabled: true }>().toExtend<ComponentProps<typeof Checkbox>>();
});

it("Select 的可选值与单选、多选模式相符", () => {
  type Props = ComponentProps<typeof Select>;
  expectTypeOf<{ defaultValue: number }>().toExtend<Props>();
  expectTypeOf<{ defaultValue: string[] }>().not.toExtend<Props>();
  expectTypeOf<{ multiple: true; defaultValue: string[] }>().toExtend<Props>();
  expectTypeOf<{ multiple: true; defaultValue: string }>().not.toExtend<Props>();
});

it("asChild 必须接收单个可合并属性的元素", () => {
  type Text = { asChild: true; children: string };
  expectTypeOf<Text>().not.toExtend<ComponentProps<typeof Segments>>();
  expectTypeOf<Text & { defaultValue: string }>().not.toExtend<ComponentProps<typeof Tabs>>();
  expectTypeOf<Text & { "aria-label": string }>().not.toExtend<ComponentProps<typeof TabsList>>();
  expectTypeOf<Text & { value: string }>().not.toExtend<ComponentProps<typeof TabsContent>>();
  expectTypeOf<Text>().not.toExtend<ComponentProps<typeof DialogTitle>>();
  expectTypeOf<Text>().not.toExtend<ComponentProps<typeof DialogDescription>>();
});
