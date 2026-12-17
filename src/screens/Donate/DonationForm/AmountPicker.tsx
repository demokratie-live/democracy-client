import React, { useId, useState } from "react";
import { InputAccessoryView, Keyboard, Platform } from "react-native";
import styled from "styled-components/native";
import { formatEuroShort, parseEuroInput } from "../../../lib/formatEuro";

const Presets = styled.View`
  flex-direction: row;
  flex-wrap: wrap;
  margin-horizontal: -4px;
`;

const Preset = styled.TouchableOpacity<{ selected: boolean }>`
  min-width: 70px;
  margin: 4px;
  padding-vertical: 10px;
  padding-horizontal: 14px;
  border-radius: 6px;
  border-width: 1px;
  border-color: ${({ selected }) => (selected ? "#4494d3" : "#d6d6d6")};
  background-color: ${({ selected }) => (selected ? "#eaf3fb" : "#fff")};
  align-items: center;
`;

const PresetText = styled.Text<{ selected: boolean }>`
  font-size: 16px;
  font-weight: ${({ selected }) => (selected ? "700" : "400")};
  color: #333;
`;

const CustomRow = styled.View`
  flex-direction: row;
  align-items: center;
  margin-top: 8px;
  border-width: 1px;
  border-color: #d6d6d6;
  border-radius: 6px;
  padding-horizontal: 12px;
`;

const CustomInput = styled.TextInput`
  flex: 1;
  font-size: 16px;
  padding-vertical: 10px;
  color: #333;
`;

const Suffix = styled.Text`
  font-size: 16px;
  color: #777;
`;

// iOS: Die Zahlentastatur hat keine Eingabetaste. React Native ergänzt sonst eine Leiste mit fest
// englischem „Done“ – daher eine eigene mit „Fertig“.
const Toolbar = styled.View`
  flex-direction: row;
  justify-content: flex-end;
  background-color: #f6f6f6;
  border-top-width: 1px;
  border-top-color: #d6d6d6;
`;

const DoneButton = styled.TouchableOpacity`
  padding-vertical: 10px;
  padding-horizontal: 18px;
`;

const DoneText = styled.Text`
  font-size: 16px;
  font-weight: 600;
  color: #4494d3;
`;

interface Props {
  presets: number[];
  valueCents: number | null;
  onChange: (cents: number | null) => void;
  disabled?: boolean;
}

/** Cent als Eingabe, wie man sie tippt: „15“ oder „7,30“. */
const inputText = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace(".", ","));

export const AmountPicker: React.FC<Props> = ({ presets, valueCents, onChange, disabled }) => {
  // Ein übernommener Betrag, der kein Vorschlag ist (z. B. 15 € beim Wechsel auf „einmalig“), steht im
  // Eingabefeld: Der Button darf keinen Betrag nennen, den das Formular nicht zeigt.
  const [customText, setCustomText] = useState(() =>
    valueCents !== null && !presets.includes(valueCents) ? inputText(valueCents) : "",
  );
  const accessoryId = `donate-amount-${useId()}`;

  const choosePreset = (cents: number) => {
    setCustomText("");
    onChange(cents);
  };

  const changeCustom = (text: string) => {
    setCustomText(text);
    onChange(parseEuroInput(text));
  };

  return (
    <>
      <Presets accessibilityRole="radiogroup" accessibilityLabel="Betrag auswählen">
        {presets.map((cents) => {
          const selected = customText === "" && valueCents === cents;
          return (
            <Preset
              key={cents}
              selected={selected}
              disabled={disabled}
              onPress={() => choosePreset(cents)}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={formatEuroShort(cents)}
              testID={`donate-amount-${cents}`}
            >
              <PresetText selected={selected}>{formatEuroShort(cents)}</PresetText>
            </Preset>
          );
        })}
      </Presets>
      <CustomRow>
        <CustomInput
          value={customText}
          onChangeText={changeCustom}
          editable={!disabled}
          placeholder="Anderer Betrag"
          placeholderTextColor="#9b9b9b"
          keyboardType="decimal-pad"
          inputAccessoryViewID={Platform.OS === "ios" ? accessoryId : undefined}
          accessibilityLabel="Anderer Betrag in Euro"
          testID="donate-amount-custom"
        />
        <Suffix>€</Suffix>
      </CustomRow>
      {Platform.OS === "ios" && (
        <InputAccessoryView nativeID={accessoryId}>
          <Toolbar>
            <DoneButton onPress={Keyboard.dismiss} accessibilityRole="button" testID="donate-amount-done">
              <DoneText>Fertig</DoneText>
            </DoneButton>
          </Toolbar>
        </InputAccessoryView>
      )}
    </>
  );
};
