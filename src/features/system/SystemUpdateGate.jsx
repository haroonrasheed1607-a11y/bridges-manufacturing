import { React } from "../../vendor/react-runtime.js";
import { manufacturingApi } from "../../api/supabaseClient.js";
import { pollSystemStatus, subscribeSystemUpdating } from "./systemAvailability.js";
import { manufacturingWorkLogo } from "../../assets/workLogo.js";

export function SystemUpdateGate({ children }) {
  const [state, setState] = React.useState("checking");
  const statusPoller = React.useRef(null);
  React.useEffect(() => {
    const unsubscribe = subscribeSystemUpdating(value => setState(value ? "updating" : "ready"));
    const poller = pollSystemStatus(manufacturingApi.systemStatus, () => {
      setState(current => current === "updating" ? current : "unavailable");
    });
    statusPoller.current = poller;
    return () => {
      unsubscribe();
      poller.stop();
      statusPoller.current = null;
    };
  }, []);

  function retry() {
    setState(current => current === "unavailable" ? "checking" : current);
    statusPoller.current?.check();
  }

  return state === "ready" ? children : <SystemUpdateScreen state={state} onRetry={retry} />;
}

export function SystemUpdateScreen({ state, onRetry }) {
  return (
    <main className="system-update-screen">
      <section>
        <img src={manufacturingWorkLogo} alt="Bridges" />
        <div role="status" aria-live="polite">
          <h1>{state === "updating" ? "System under update, please wait" : state === "checking" ? "Checking system availability…" : "Unable to reach Bridges Manufacturing."}</h1>
          <p>{state === "updating" ? "A backend update is in progress. The application will resume automatically when it is ready." : "Checking again automatically…"}</p>
        </div>
        {state === "unavailable" && <button type="button" onClick={onRetry}>Retry</button>}
      </section>
    </main>
  );
}
