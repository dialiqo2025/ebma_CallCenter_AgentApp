import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LeadAction, LeadDetails, ls } from "../components/LeadDetails";
import {
  getLeads,
  leadName,
  displayLeadNumber,
  type CampaignConfig,
  type Lead,
} from "../services/leads";
import type { AgentSession } from "../types";
import { colors } from "../theme/colors";
import { extractErrorMessage } from "../utils/format";

export function LeadsScreen(props: {
  session: AgentSession;
  campaign: CampaignConfig | null;
  onCall: (lead: Lead) => void;
  callingDisabled: boolean;
  configError?: string;
  onRetryConfig?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Lead | null>(null);
  const request = useRef(0);
  const fetchPage = async (nextPage = 1) => {
    const token = ++request.current;
    setLoading(true);
    setError("");
    try {
      const result = await getLeads(props.session, search.trim(), nextPage);
      if (token !== request.current) return;
      setLeads((old) =>
        nextPage === 1
          ? result
          : Array.from(
              new Map(
                [...old, ...result].map((item) => [
                  item.lead_management_uuid,
                  item,
                ]),
              ).values(),
            ),
      );
      setPage(nextPage);
      setMore(result.length === 25);
    } catch (err) {
      if (token === request.current) setError(extractErrorMessage(err));
    } finally {
      if (token === request.current) setLoading(false);
    }
  };
  useEffect(() => {
    ++request.current;
    setLoading(true);
    setLeads([]);
    const timer = setTimeout(() => void fetchPage(), 300);
    return () => {
      clearTimeout(timer);
      ++request.current;
    };
  }, [search, props.session]);
  return (
    <View style={ls.screen}>
      <View style={[ls.header, { gap: 10 }]}>
        <View style={{ flex: 1 }}>
          <Text style={ls.title}>My leads</Text>
          <Text style={ls.body}>Your contacts, ready to connect.</Text>
        </View>
        <Pressable
          accessibilityLabel="Create lead"
          disabled={!props.campaign}
          onPress={() =>
            setSelected({
              lead_management_uuid: "",
              first_name: "",
              phone_number: "",
            })
          }
          style={ls.icon}
        >
          <Ionicons name="add-circle" size={34} color={colors.brandB} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
        <TextInput
          accessibilityLabel="Search leads by name or phone"
          placeholder="Search name or phone number"
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
          style={ls.input}
        />
      </View>
      {!props.campaign && (
        <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          {props.configError ? (
            <>
              <Text style={ls.body}>{props.configError}</Text>
              <LeadAction
                label="Retry campaign settings"
                onPress={() => props.onRetryConfig?.()}
              />
            </>
          ) : (
            <ActivityIndicator color={colors.brandB} />
          )}
        </View>
      )}
      <FlatList
        data={leads}
        keyExtractor={(item) => item.lead_management_uuid}
        contentContainerStyle={[ls.content, { paddingBottom: 110 }]}
        refreshing={loading && page === 1}
        onRefresh={() => void fetchPage()}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${leadName(item)}`}
            disabled={!props.campaign}
            onPress={() => setSelected(item)}
            style={ls.card}
          >
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: colors.surface2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    color: colors.success,
                    fontWeight: "700",
                    fontSize: 18,
                  }}
                >
                  {leadName(item).slice(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={ls.heading}>{leadName(item)}</Text>
                <Text style={ls.body}>
                  {displayLeadNumber(item, props.campaign?.masked ?? true)}
                </Text>
                <Text style={ls.label}>
                  {item.disposition?.[0]?.name ||
                    item.pbx_lead_status?.[0]?.name ||
                    "New lead"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" color={colors.muted} size={20} />
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          !loading && !error ? (
            <View style={ls.card}>
              <Ionicons name="people-outline" size={40} color={colors.muted} />
              <Text style={ls.heading}>
                {search ? "No matching leads" : "No leads yet"}
              </Text>
              <Text style={ls.body}>
                {search
                  ? "Try a different name or phone number."
                  : "Create a lead or ask your supervisor to assign contacts."}
              </Text>
            </View>
          ) : null
        }
        ListFooterComponent={
          <View style={{ gap: 12 }}>
            {loading && <ActivityIndicator color={colors.brandB} />}
            {!!error && (
              <>
                <Text style={{ color: colors.danger }}>{error}</Text>
                <LeadAction label="Retry" onPress={() => void fetchPage()} />
              </>
            )}
            {more && !loading && (
              <LeadAction
                secondary
                label="Load more leads"
                onPress={() => void fetchPage(page + 1)}
              />
            )}
          </View>
        }
      />
      {selected && props.campaign && (
        <LeadDetails
          session={props.session}
          lead={selected}
          campaign={props.campaign}
          onClose={() => setSelected(null)}
          onSaved={() => void fetchPage()}
          onCall={props.onCall}
          callingDisabled={props.callingDisabled}
        />
      )}
    </View>
  );
}
