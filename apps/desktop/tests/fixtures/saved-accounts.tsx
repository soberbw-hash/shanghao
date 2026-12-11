import { createRoot } from "react-dom/client";
import { AccountPage } from "../../src/renderer/src/pages/AccountPage";
import { useAccountStore } from "../../src/renderer/src/store/accountStore";
import "../../src/renderer/src/styles/index.css";

useAccountStore.setState({
  snapshot: { status: "signed_out", configured: true, guestAllowed: false },
  isHydrating: false,
});
createRoot(document.getElementById("root")!).render(<AccountPage />);
