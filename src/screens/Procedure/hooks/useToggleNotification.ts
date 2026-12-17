import { useCallback, useContext, useMemo } from "react";
import { Alert, Linking } from "react-native";
import { useApolloClient } from "@apollo/client";
import {
  useToggleNotificationMutation,
  ProcedureDocument,
  ProcedureQuery,
  ProcedureQueryVariables,
} from "../../../__generated__/graphql";
import { NotificationsContext } from "../../../api/state/notificationPermission";
import { useRecoilValue } from "recoil";
import { constituencyState } from "../../../api/state/constituency";

type UseToggleNotificationParams = {
  procedureId: string;
  data?: ProcedureQuery;
  /** Nicht mehr genutzt; bleibt für die bestehenden Aufrufer. */
  navigation?: unknown;
};

/**
 * Die Glocke abonniert das Ergebnis eines Vorgangs. Sind die Ergebnis-Benachrichtigungen aus, fragt
 * sie erst, ob sie eingeschaltet werden sollen.
 */
export function useToggleNotification({
  procedureId,
  data,
}: UseToggleNotificationParams) {
  const { notificationSettings, active, enable } =
    useContext(NotificationsContext);
  const client = useApolloClient();
  const constituency = useRecoilValue(constituencyState);
  const constituencies = useMemo(
    () => (constituency ? [constituency] : []),
    [constituency],
  );
  const variables = useMemo<ProcedureQueryVariables>(
    () => ({ id: procedureId, constituencies }),
    [procedureId, constituencies],
  );

  const [toggleNotificationMutation] = useToggleNotificationMutation({
    variables: { procedureId },
    refetchQueries: [{ query: ProcedureDocument, variables }],
  });

  const toggle = useCallback(
    (current: ProcedureQuery) =>
      toggleNotificationMutation({
        optimisticResponse: {
          toggleNotification: {
            __typename: "Procedure",
            notify: !current.procedure.notify,
            procedureId: current.procedure.procedureId,
          },
        },
        update: (proxy, { data: mutationData }) => {
          const procedureData = proxy.readQuery<
            ProcedureQuery,
            ProcedureQueryVariables
          >({ query: ProcedureDocument, variables });
          if (procedureData && mutationData?.toggleNotification) {
            proxy.writeQuery({
              query: ProcedureDocument,
              variables,
              data: {
                ...procedureData,
                procedure: {
                  ...procedureData.procedure,
                  notify: mutationData.toggleNotification.notify,
                },
              },
            });
          }
        },
      }),
    [toggleNotificationMutation, variables],
  );

  const switchOnAndSubscribe = useCallback(async () => {
    const result = await enable({ outcomePushs: true });
    if (result === "enabled") {
      // Das Einschalten abonniert alle eigenen Abstimmungen; vielleicht ist dieser Vorgang schon dabei.
      const fresh = await client.query<ProcedureQuery, ProcedureQueryVariables>(
        { query: ProcedureDocument, variables, fetchPolicy: "network-only" },
      );
      if (!fresh.data.procedure.notify) await toggle(fresh.data);
    } else if (result === "blocked") {
      Alert.alert(
        "Benachrichtigungen sind aus",
        "Erlaube DEMOCRACY in den Einstellungen Deines Geräts, Mitteilungen zu senden.",
        [
          { text: "Später", style: "cancel" },
          {
            text: "Einstellungen öffnen",
            onPress: () => Linking.openSettings(),
          },
        ],
      );
    } else if (result === "failed") {
      Alert.alert(
        "Das hat nicht geklappt",
        "Bitte versuche es später noch einmal.",
      );
    }
  }, [enable, client, variables, toggle]);

  const clickBell = useCallback(() => {
    if (!data) return;
    if (active && notificationSettings.outcomePushs) {
      toggle(data);
      return;
    }
    Alert.alert(
      "Ergebnis erhalten?",
      "Dafür schaltest Du die Benachrichtigungen über Ergebnisse ein. Das kannst Du jederzeit in den Einstellungen ändern.",
      [
        { text: "Abbrechen", style: "cancel" },
        { text: "Einschalten", onPress: () => switchOnAndSubscribe() },
      ],
    );
  }, [
    data,
    active,
    notificationSettings.outcomePushs,
    toggle,
    switchOnAndSubscribe,
  ]);

  return clickBell;
}
