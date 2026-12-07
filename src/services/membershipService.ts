import apiClient, { extractData, type ApiError } from './apiClient';
import type { Tone } from '../components/Ui/kit';

/**
 * Membership cards: farmers (ASR-000123, valid one year) and agents' staff ID cards (VBA-0001).
 * Types mirror dash-api src/routes/membership.ts.
 */

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type MembershipStatus = 'active' | 'expiring' | 'expired' | 'suspended';

interface CardBase {
  user_id: string;
  member_no: number;
  /** ASR-000123 or VBA-0001. */
  member_code: string;
  full_name: string;
  photo: string | null;
  province: string | null;
  district: string | null;
  sector: string | null;
  member_since: Timestamp;
  status: MembershipStatus;
  verify_url: string;
  /** PNG data URL of the QR code pointing at verify_url. */
  qr_code: string;
}

export interface FarmerCard extends CardBase {
  kind: 'farmer';
  farms: number;
  trees: number;
  hectares: number;
  varieties: string[];
  /** The UPI number. */
  land_title: string | null;
  profile_verified: boolean;
  valid_from: Timestamp | null;
  valid_until: Timestamp | null;
}

export interface AgentCard extends CardBase {
  kind: 'agent';
  role_title: string;
  specialization: string | null;
  /** Areas the agent covers, e.g. "Kimironko, Gasabo". */
  areas: string[];
}

export type MembershipCard = FarmerCard | AgentCard;

/** What the public verification page sees: never phone or national ID. */
export type PublicCard =
  | {
      kind: 'farmer';
      valid: boolean;
      status: MembershipStatus;
      member_code: string;
      full_name: string;
      photo: string | null;
      district: string | null;
      sector: string | null;
      profile_verified: boolean;
      valid_until: Timestamp | null;
      member_since: Timestamp;
    }
  | {
      kind: 'agent';
      valid: boolean;
      status: MembershipStatus;
      member_code: string;
      full_name: string;
      photo: string | null;
      role_title: string;
      areas: string[];
      district: string | null;
      sector: string | null;
      profile_verified: true;
      valid_until: null;
      member_since: Timestamp;
    };

const errorMessage = (error: unknown, fallback: string): string => {
  const err = error as ApiError;
  return err.response?.data?.message || err.message || fallback;
};

/** The signed-in farmer's membership card (issued on first view). */
export async function getMyCard(): Promise<FarmerCard> {
  try {
    return extractData<FarmerCard>(await apiClient.get('/membership/me'));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load your membership card'));
  }
}

/** The signed-in agent's staff ID card. */
export async function getMyAgentCard(): Promise<AgentCard> {
  try {
    return extractData<AgentCard>(await apiClient.get('/membership/agent/me'));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load your agent ID card'));
  }
}

/** A farmer's card (or, for admins, an agent's staff card), for staff to print. */
export async function getFarmerCard(userId: string): Promise<MembershipCard> {
  try {
    return extractData<MembershipCard>(await apiClient.get(`/membership/${userId}/card`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to load the membership card'));
  }
}

export async function renewMembership(userId: string): Promise<FarmerCard> {
  try {
    return extractData<FarmerCard>(await apiClient.post(`/membership/${userId}/renew`));
  } catch (error) {
    throw new Error(errorMessage(error, 'Failed to renew membership'));
  }
}

/** Public check of a card from its QR code (no login). */
export async function verifyCard(token: string): Promise<PublicCard> {
  try {
    return extractData<PublicCard>(await apiClient.get(`/membership/verify/${encodeURIComponent(token)}`));
  } catch (error) {
    const err = error as ApiError;
    if (err.response?.status === 404) throw new Error(err.response.data?.message || 'This card is not recognised.');
    throw new Error(errorMessage(error, 'Could not check this card right now'));
  }
}

export const MEMBERSHIP_STATUS: Record<MembershipStatus, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'brand' },
  expiring: { label: 'Expiring soon', tone: 'amber' },
  expired: { label: 'Expired', tone: 'rose' },
  suspended: { label: 'Suspended', tone: 'slate' },
};
