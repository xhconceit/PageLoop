import { Button } from "@pageloop/ui/components/button";
import { type MaterialLoaderOptions, useMaterialLoader } from "../hooks/use-material-loader";

export function MaterialLoader(props: MaterialLoaderOptions) {
  const { error, retry } = useMaterialLoader(props);
  if (error !== null) {
    return (
      <div className="grid justify-items-start gap-4 p-6 text-sm">
        <p role="alert">无法打开这份资料。{error}</p>
        <Button type="button" onClick={retry}>
          重新读取
        </Button>
      </div>
    );
  }
  return (
    <p role="status" className="p-6 text-sm">
      正在读取学习资料…
    </p>
  );
}
