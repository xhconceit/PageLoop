import { BrowserRouter } from "react-router";
import { StorageGate } from "./layouts/storage/storage-gate";
import { AppRoutes } from "./router/app-routes";

export default function App() {
  return (
    <StorageGate>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </StorageGate>
  );
}
