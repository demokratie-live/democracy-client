import React, { useEffect, useState } from "react";
import { Text } from "react-native";
import styled from "styled-components/native";
import Pdf from "react-native-pdf";
import ReactNativeBlobUtil from "react-native-blob-util";
import { useRoute, RouteProp } from "@react-navigation/core";
import { RootStackParamList } from "../../app/_layout";
import { useNavigation } from "expo-router";
import { linking } from "../../lib/linking";
import { Centered } from "../../components/Centered";
import { Button } from "../../components/Button";

const Container = styled.View`
  flex: 1;
  background-color: white;
`;

const PdfViewer = styled(Pdf)`
  flex: 1;
`;

type PdfScreenRouteProp = RouteProp<RootStackParamList, "Pdf">;

// Alte Drucksachen-Links (http://dipbt.bundestag.de:80/…) würden als Klartext blockiert;
// per https leitet der Bundestag auf dserver.bundestag.de weiter.
const toHttps = (url: string) =>
  url.replace(/^http:\/\//, "https://").replace(".de:80", ".de");

// react-native-pdf lädt nach CacheDir/<sha1(url)>.pdf(.tmp) und bricht den Download beim Verlassen
// nicht ab. Öffnet man dasselbe Dokument erneut, bevor der erste Download fertig ist, überschreiben
// sich beide gegenseitig – die Anzeige bleibt ohne Fehlermeldung stehen. Daher je Versuch eine eigene Datei.
const newCacheFileName = () =>
  `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;

export const PdfScreen: React.FC = () => {
  const route = useRoute<PdfScreenRouteProp>();
  const navigation = useNavigation();
  const {
    params: { url, title },
  } = route;
  const uri = toHttps(url);
  const [failed, setFailed] = useState(false);
  const [cacheFileName, setCacheFileName] = useState(newCacheFileName);

  useEffect(() => {
    navigation.setOptions({ title });
  }, [navigation, title]);

  useEffect(() => {
    const file = `${ReactNativeBlobUtil.fs.dirs.CacheDir}/${cacheFileName}`;
    return () => {
      ReactNativeBlobUtil.fs.unlink(file).catch(() => undefined);
      ReactNativeBlobUtil.fs.unlink(`${file}.tmp`).catch(() => undefined);
    };
  }, [cacheFileName]);

  if (failed) {
    return (
      <Container>
        <Centered>
          <Text>Das Dokument konnte nicht geladen werden.</Text>
          <Button
            onPress={() => {
              setCacheFileName(newCacheFileName());
              setFailed(false);
            }}
            text="Nochmal versuchen"
            textColor="blue"
            backgroundColor="transparent"
          />
          <Button
            onPress={linking(uri)}
            text="Im Browser öffnen"
            textColor="blue"
            backgroundColor="transparent"
          />
        </Centered>
      </Container>
    );
  }

  return (
    <Container>
      <PdfViewer
        key={cacheFileName}
        maxScale={10}
        // Default true: react-native-blob-util (seit 0.16) bricht damit auf Android jeden Download mit
        // „Use of own trust manager but none defined" ab, die Anzeige bliebe bei 0 %.
        trustAllCerts={false}
        source={{ uri, cacheFileName }}
        onError={(error) => {
          if (__DEV__) console.warn("PDF konnte nicht geladen werden", uri, error);
          setFailed(true);
        }}
      />
    </Container>
  );
};
