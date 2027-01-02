import { useMatch } from "react-router";
import { paths } from "../../config/paths";

// 只接受不带前导零的十进制正整数，避免 /reader/05 和 /reader/5 指向同一份资料。
export function useReaderId() {
  const value = useMatch(paths.reader.path)?.params.materialId;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && String(id) === value ? id : null;
}
