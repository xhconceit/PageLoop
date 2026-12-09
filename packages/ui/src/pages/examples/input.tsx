import { useState } from "react";
import { Input } from "../../components/input";
import { ExampleTable } from "./shared/example-table";

export function InputExamples() {
  const [quantity, setQuantity] = useState("1");
  const invalid = !/^\d+$/.test(quantity) || Number(quantity) > 32;

  return (
    <section aria-labelledby="input-title" className="mb-8">
      <h2 id="input-title" className="text-lg">Input 输入框</h2>
      <ExampleTable label="Input 输入框" columns={["type", "default", "readOnly", "disabled"]}
        className="[&_td]:min-w-44 [&_th]:whitespace-nowrap">
        <tr>
          <th scope="row"><code>text</code></th>
          <td>
            <label htmlFor="input-quantity" className="mb-1 block">数量（0–32）</label>
            <Input id="input-quantity" value={quantity} inputMode="numeric"
              onChange={(event) => setQuantity(event.currentTarget.value)}
              aria-invalid={invalid} aria-describedby={invalid ? "input-quantity-error" : undefined} />
            <p id="input-quantity-error" className={invalid ? "mt-1 text-error" : "invisible mt-1"}>
              请输入 0 到 32 之间的整数。
            </p>
          </td>
          <td><Input readOnly aria-label="数量（只读）" value="1" /></td>
          <td><Input disabled aria-label="数量（禁用）" value="1" /></td>
        </tr>
        <tr>
          <th scope="row"><code>search</code></th>
          <td>
            <Input type="search" aria-label="搜索关键词" placeholder="搜索关键词" />
          </td>
          <td><Input type="search" readOnly aria-label="关键词（只读）" value="蓝色" /></td>
          <td><Input type="search" disabled aria-label="搜索（禁用）" placeholder="搜索不可用" /></td>
        </tr>
      </ExampleTable>
    </section>
  );
}
