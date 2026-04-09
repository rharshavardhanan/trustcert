export type InstitutionSummary = {
  id: string;
  name: string;
  domain: string;
  domain_verified: boolean;
  cert_count: number;
};

export type Certificate = {
  cert_id: string;
  recipient_name: string;
  recipient_id: string;
  course: string;
  grade: string;
  institution: string;
  institution_id: string;
  issued_at: string;
  valid_until?: string;
  payload_hash: string;
  signature: string;
  qr_base64: string;
};

export type VerifyResult = {
  valid: boolean;
  status: string;
  message: string;
  cert_id?: string;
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
  hash_matches?: boolean;
  signature_valid?: boolean;
  public_key_used?: string;
};
