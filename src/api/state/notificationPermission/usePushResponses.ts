import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import { router, useRootNavigationState } from "expo-router";
import { pushDataOf } from "../../../lib/push";
import { currentLegislaturPeriod } from "../../../data/legislaturPeriods";

/** Öffnet beim Antippen einer Benachrichtigung den Vorgang oder die Sitzungswoche. */
export const usePushResponses = () => {
  const response = Notifications.useLastNotificationResponse();
  const navigationReady = !!useRootNavigationState()?.key;
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response || !navigationReady) return;
    if (
      response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
    ) {
      return;
    }
    const id = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handled.current === id) return;
    handled.current = id;

    const { category, procedureId } = pushDataOf(response);
    if (procedureId) {
      router.push({
        pathname: "/procedure/[procedureId]",
        params: { procedureId },
      });
    } else if (category === "conferenceWeek") {
      router.navigate(
        `/(sidebar)/${currentLegislaturPeriod}/Procedures/Sitzungswoche`
      );
    }
  }, [response, navigationReady]);
};
