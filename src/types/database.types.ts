// Schema types derived from the SQL migrations in this repository.
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };

type Table<Row, Required extends keyof Row = never, Relationships extends object[] = []> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

type ForeignKey<Name extends string, Column extends string, Relation extends string> = {
  foreignKeyName: Name;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Relation;
  referencedColumns: ["id"];
};

export type Database = {
  public: {
    Tables: {
      vero_verification_challenges: Table<{user_id:string;challenge_id:string;code:string;expires_at:string},'user_id'|'challenge_id'|'code'|'expires_at'>;
      vero_discovery_settings: Table<{
        user_id: string;
        birth_date: string | null;
        gender: string | null;
        country: string | null;
        city: string | null;
        want_kind: string;
        want_gender: string;
        age_min: number | null;
        age_max: number | null;
        region: string;
        countries: string[];
      }, 'user_id'>;
      profiles: Table<{
        id: string;
        profile_type: Database['public']['Enums']['profile_type'];
        display_name: string | null;
        couple_name: string | null;
        bio: string | null;
        avatar_url: string | null;
        avatar_locked: boolean | null;
        verification_status: Database['public']['Enums']['verification_status'] | 'approved' | null;
        banned_at?: string | null;
        vero_discoverable?: boolean;
        verified_at: string | null;
        identity_verified_at: string | null;
        strikes: number | null;
        active_intent_id: string | null;
        accepted_dynamics: Json | null;
        created_at: string | null;
        updated_at: string | null;
        terms_accepted_at: string | null;
        preferences: Json | null;
      }, 'id', [
        ForeignKey<'fk_profiles_active_intent', 'active_intent_id', 'intents'>,
      ]>;
      intents: Table<{
        id: string;
        key: string;
        title: string;
        description: string | null;
        icon: string | null;
        created_at: string | null;
      }, 'key' | 'title'>;
      gallery_photos: Table<{
        id: string;
        owner_id: string;
        url: string;
        status: Database['public']['Enums']['photo_status'] | null;
        reviewed_by: string | null;
        reviewed_at: string | null;
        rejection_reason: string | null;
        created_at: string | null;
      }, 'owner_id' | 'url', [
        ForeignKey<'gallery_photos_owner_id_fkey', 'owner_id', 'profiles'>,
      ]>;
      verification_requests: Table<{
        id: string;
        user_id: string;
        status: Database['public']['Enums']['verification_request_status'] | null;
        selfie_url: string;
        proof_url: string;
        profile_photo_path: string | null;
        liveness_path?: string | null;
        liveness_mime?: 'video/mp4'|'video/webm'|null;
        challenge_code?: string;
        submitted_profile_type: Database['public']['Enums']['profile_type'] | null;
        submitted_name: string | null;
        reviewed_by: string | null;
        reviewed_at: string | null;
        admin_notes: string | null;
        created_at: string | null;
        updated_at: string | null;
      }, 'user_id' | 'selfie_url' | 'proof_url', [
        ForeignKey<'verification_requests_user_id_fkey', 'user_id', 'profiles'>,
      ]>;
      connections: Table<{
        id: string;
        connection_type: Database['public']['Enums']['connection_type'];
        status: Database['public']['Enums']['connection_status'] | null;
        initiated_by: string | null;
        created_at: string | null;
        updated_at: string | null;
      }, 'connection_type', [
        ForeignKey<'connections_initiated_by_fkey', 'initiated_by', 'profiles'>,
      ]>;
      connection_members: Table<{
        connection_id: string;
        profile_id: string;
        role: Database['public']['Enums']['member_role'];
        joined_at: string | null;
      }, 'connection_id' | 'profile_id' | 'role', [
        ForeignKey<'connection_members_connection_id_fkey', 'connection_id', 'connections'>,
        ForeignKey<'connection_members_profile_id_fkey', 'profile_id', 'profiles'>,
      ]>;
      messages: Table<{
        id: string;
        connection_id: string;
        sender_id: string;
        body: string;
        media_urls: Json | null;
        read_by: Json | null;
        created_at: string | null;
      }, 'connection_id' | 'sender_id' | 'body', [
        ForeignKey<'messages_connection_id_fkey', 'connection_id', 'connections'>,
        ForeignKey<'messages_sender_id_fkey', 'sender_id', 'profiles'>,
      ]>;
      reports: Table<{
        id: string;
        reporter_id: string;
        reported_profile_id: string;
        reason: string;
        details: string | null;
        resolved_at: string | null;
        resolved_by: string | null;
        action_taken: string | null;
        created_at: string | null;
      }, 'reporter_id' | 'reported_profile_id' | 'reason', [
        ForeignKey<'reports_reporter_id_fkey', 'reporter_id', 'profiles'>,
        ForeignKey<'reports_reported_profile_id_fkey', 'reported_profile_id', 'profiles'>,
      ]>;
      admin_users: Table<{
        user_id: string;
        email: string;
        granted_by: string | null;
        created_at: string | null;
      }, 'user_id' | 'email'>;
      profile_interactions: Table<{
        id: string;
        actor_id: string | null;
        target_id: string | null;
        interaction_type: Database['public']['Enums']['interaction_type'];
        created_at: string | null;
      }, 'interaction_type', [
        ForeignKey<'profile_interactions_actor_id_fkey', 'actor_id', 'profiles'>,
        ForeignKey<'profile_interactions_target_id_fkey', 'target_id', 'profiles'>,
      ]>;
      notifications: Table<{
        id: string;
        user_id: string;
        type: Database['public']['Enums']['notification_type'];
        title: string;
        message: string;
        data: Json | null;
        is_read: boolean | null;
        created_at: string | null;
      }, 'user_id' | 'type' | 'title' | 'message', [
        ForeignKey<'notifications_user_id_fkey', 'user_id', 'profiles'>,
      ]>;
      push_subscriptions: Table<{
        id: string;
        user_id: string;
        endpoint: string;
        p256dh: string;
        auth: string;
        user_agent: string | null;
        created_at: string | null;
        updated_at: string | null;
      }, 'user_id' | 'endpoint' | 'p256dh' | 'auth', [
        ForeignKey<'push_subscriptions_user_id_fkey', 'user_id', 'profiles'>,
      ]>;
    };
    Views: Record<never, never>;
    Functions: {
      vero_issue_verification_challenge: { Args: {p_user:string;p_challenge:string;p_code:string};Returns:{id:string;code:string;expires_at:string} };
      vero_submit_live_identity: { Args: {p_user:string;p_request:string;p_profile_type:'single'|'couple';p_name:string;p_challenge:string;p_mime:'video/mp4'|'video/webm'};Returns:undefined };
      vero_admin_overview: { Args: { p_actor:string }; Returns: Record<string,number> };
      vero_admin_report_list: { Args: { p_actor:string; p_reviewed:boolean; p_before?:string }; Returns: Array<{
        id:string;reporter_name:string;reported_name:string;reported_id:string;reason:string;details:string|null;
        decision:'dismiss'|'suspend'|null;note:string|null;reviewed_at:string|null;suspended:boolean;protected_admin:boolean;
      }> };
      vero_admin_review_report: { Args: { p_actor:string;p_report:string;p_decision:string;p_note:string }; Returns: 'saved'|'reviewed'|'protected'|'invalid'|'missing' };
      vero_turn_access: { Args: { p_room: string }; Returns: "allowed" | "denied" | "limited" };
      vero_plan_status: { Args: Record<never, never>; Returns: { plan: "free" | "premium"; limit: number | null; used: number; remaining: number | null; active_until: string | null; reset_at: string } };
      vero_live_chemistry: { Args: { p_viewer: string; p_room: string; p_action: string }; Returns: { state: "unavailable" | "available" | "waiting" | "declined" | "match"; room?: string } };
      vero_live_queue: { Args: { p_ticket: string; p_action: string; p_reason?: string }; Returns: { state: "waiting" | "offer" | "ready" | "ended" | "busy" | "limit"; room?: string; name?: string; own_count?: 1 | 2; peer_count?: 1 | 2; accepted?: boolean; initiator?: boolean } };
      vero_has_intro: { Args: { p_owner: string }; Returns: boolean };
      vero_video_signal: { Args: { p_room: string; p_action: string; p_token?: string; p_sdp?: string }; Returns: { token: string; outgoing: boolean; offer: string; answer: string | null } | null };
      is_verified: { Args: { profile_id: string }; Returns: boolean };
      submit_identity_verification: {
        Args: { p_user: string; p_request: string; p_profile_type: 'single' | 'couple'; p_name: string };
        Returns: undefined;
      };
      review_identity_verification: {
        Args: { p_reviewer: string; p_request: string; p_approve: boolean };
        Returns: boolean;
      };
      vero_connections: {
        Args: Record<never, never>;
        Returns: Array<{
          person_id: string; name: string; avatar: string | null; profile_kind: string;
          match_status: string | null; requested_by_me: boolean | null; room_id: string | null;
        }>;
      };
      vero_connection_action: {
        Args: { p_viewer: string; p_target: string; p_action: string };
        Returns: boolean;
      };
      vero_room: {
        Args: { p_room: string };
        Returns: { name: string; messages: Array<{ id: number; mine: boolean; body: string; created_at: string }> } | null;
      };
      vero_room_action: {
        Args: { p_viewer: string; p_room: string; p_action: string; p_text: string };
        Returns: boolean;
      };
      is_admin: { Args: Record<never, never>; Returns: boolean };
      get_candidates: { Args: { limit_count?: number }; Returns: Database['public']['Tables']['profiles']['Row'][] };
      handle_new_swipe: {
        Args: { target_id: string; interaction_type: Database['public']['Enums']['interaction_type'] };
        Returns: { is_match: boolean; connection_id?: string };
      };
    };
    Enums: {
      profile_type: 'single' | 'couple';
      verification_status: 'unverified' | 'pending' | 'verified' | 'rejected' | 'banned';
      verification_request_status: 'pending' | 'approved' | 'rejected';
      photo_status: 'approved' | 'pending_review' | 'rejected';
      connection_type: 'one_to_one' | 'two_to_one' | 'one_to_two' | 'group';
      connection_status: 'pending' | 'matched' | 'blocked';
      member_role: 'single' | 'couple';
      interaction_type: 'like' | 'pass' | 'superlike';
      notification_type: 'match' | 'system' | 'verification' | 'social';
    };
    CompositeTypes: Record<never, never>;
  };
};
