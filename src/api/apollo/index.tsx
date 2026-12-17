import { RestLink } from "apollo-link-rest";
import { onError } from "@apollo/client/link/error";
import { authLinkMiddleware, authLinkAfterware } from "./Auth";
import { GRAPHQL_SERVER_LOCAL, GRAPHQL_URL } from "../config";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { versionLinkMiddleware } from "./Version";
import {
  ApolloClient,
  InMemoryCache,
  ApolloLink,
  HttpLink,
} from "@apollo/client";
import { typePolicies } from "./TypePolicies";
import { NativeModules } from "react-native";
import { applicationIdLinkMiddleware } from "./ApplicationId";
import Constants from "expo-constants";

const cache = new InMemoryCache({
  typePolicies,
});

let graphQlUri = GRAPHQL_URL;
if (process.env.NODE_ENV === "development" && GRAPHQL_SERVER_LOCAL) {
  // extract democracy api hostname from package bundler url
  const scriptURL = (NativeModules.SourceCode as { scriptURL: string })
    .scriptURL;
  const address = scriptURL.split("://")[1].split("/")[0];
  const hostname = address.split(":")[0];
  graphQlUri = `http://${hostname}:3000`;
}
console.log("GRAPHQL_URL", graphQlUri);
const httpLink = new HttpLink({
  uri: graphQlUri,
});

const errorLink = onError(({ graphQLErrors, networkError, operation }) => {
  if (graphQLErrors) {
    graphQLErrors.forEach(({ message, locations, path }) => {
      console.log(
        `[GraphQL error]: Message: ${message}, Location: ${JSON.stringify(
          locations,
          null,
          4
        )}, Path: ${JSON.stringify(path)}`
      );

      if (message === "Permission Denied") {
        AsyncStorage.removeItem("auth_token").catch(console.error);
        AsyncStorage.removeItem("auth_refreshToken").catch(console.error);
      }
    });
  }
  if (networkError) {
    const { message, name } = networkError;
    console.log(
      `[Network error]: ${JSON.stringify(networkError)}`,
      message,
      name,
      operation
    );
  }
});

// Finanzierungsstand von der Website; für Tests per DONATION_STATUS_URL umstellbar (app.config.ts)
// Ohne Cookies: Sonst ginge ein Cookie, das die Website setzt, bei jedem Abruf wieder mit.
const restLink = new RestLink({
  uri: Constants.expoConfig?.extra?.donationStatusUrl || "https://democracy-deutschland.de/api.php", // ?call=donation_status
  credentials: "omit",
});

// restLink steht VOR den Auth-/Header-Links: Die REST-Abfrage des Spendenstands an die Website darf
// keine Gerätekennung, Telefon-Hashes oder Tokens mitsenden (Trennung von Spenden und Konto). Andere
// Operationen reicht der RestLink unverändert weiter.
const link = ApolloLink.from([
  errorLink,
  restLink,
  versionLinkMiddleware,
  applicationIdLinkMiddleware,
  authLinkMiddleware,
  authLinkAfterware,
  httpLink,
]);

export const client = new ApolloClient({
  cache,
  link,
});
