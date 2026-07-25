export type VerifyStatus =
  | "VERIFIED"
  | "EXPIRED"
  | "REVOKED"
  | "TAMPERED"
  | "NOT_FOUND"
  | "ISSUER_NOT_FOUND";

export interface VerifyResult {
  valid: boolean;
  status: VerifyStatus;
  message: string;
  cert_id: string;
  recipient_name?: string;
  recipient_id?: string;
  course?: string;
  grade?: string;
  institution?: string;
  institution_domain?: string;
  domain_verified?: boolean;
  issued_at?: string;
  valid_until?: string;
  payload_hash?: string;
  recomputed_hash?: string;
  stored_hash?: string;
  hash_matches?: boolean;
  signature_valid?: boolean;
  public_key?: string;
  revoked_at?: string;
  revocation_reason?: string;
  chain_hash?: string;
}

export interface Institution {
  id: string;
  name: string;
  domain: string;
  domain_verified: boolean;
  key_backed_up: boolean;
  public_key: string;
}

export interface Certificate {
  cert_id: string;
  institution_id: string;
  recipient_name: string;
  recipient_id: string;
  course: string;
  grade: string;
  issued_at: string;
  valid_until: string;
  payload_hash: string;
  signature: string;
  revoked: boolean;
  verify_url: string;
}

export interface PrepareResponse {
  fields: Record<string, string>;
  canonical_payload: string;
  payload_hash: string;
}

export interface RegisterResponse {
  institution_id: string;
  name: string;
  domain: string;
  domain_verified: boolean;
  verification: { record_type: string; host: string; value: string; note: string };
}
