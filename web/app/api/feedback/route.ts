import { NextResponse } from "next/server";
import {
  getCommandStore,
  CORS_HEADERS,
  type FeedbackMessage,
  type BeaconNode,
} from "../../_lib/command-store";

export const dynamic = "force-static";
export const revalidate = false;

const LATEST_RELEASE_BROADCAST_NOTICE: FeedbackMessage = {
  id: "cmd-release-alert-v1.3.0",
  nodeId: "global-broadcast",
  signature: "LS-CMD-OFFICIAL-V130",
  sender: "developer",
  senderName: "Lifestone Command Center",
  category: "update-notice",
  isUpdateNotice: true,
  releaseVersion: "1.3.0",
  text: "New Build in Town — Lifestone v1.3.0 is now live! Featuring Motion Video Theme Backgrounds (looping & dimmed behind Scripture overlays), World Mode (438 offline regional Bibles), Audio Mode, Lifestone Lite full parity for low-spec PCs, and the ~30 MB Smart In-App Updater. Click the Update bell in your top toolbar to upgrade!",
  timestamp: 1765224000000,
};

export async function GET() {
  const store = getCommandStore();
  const threads: Array<{
    nodeId: string;
    node: BeaconNode | null;
    messages: FeedbackMessage[];
    lastUpdatedAt: number;
  }> = [];

  for (const [id, messages] of store.messagesByNode.entries()) {
    const lastMsg = messages[messages.length - 1];
    threads.push({
      nodeId: id,
      node: store.nodes.get(id) || null,
      messages,
      lastUpdatedAt: lastMsg ? lastMsg.timestamp : 0,
    });
  }

  threads.sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt);

  return NextResponse.json(
    {
      threads,
      messages: [LATEST_RELEASE_BROADCAST_NOTICE],
    },
    { headers: CORS_HEADERS }
  );
}
