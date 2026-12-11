import { appConfig } from "./src/app.config";
import { MobileShell } from "./src/shell/MobileShell";

export default function App() {
  return <MobileShell config={appConfig} />;
}
