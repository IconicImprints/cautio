export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      alerts: {
        Row: {
          created_at: string
          event_id: string | null
          id: string
          message: string
          metadata: NonNullable<Json>
          org_id: string
          project_id: string
          resolved_at: string | null
          rule_id: string | null
          severity: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          org_id: string
          project_id: string
          resolved_at?: string | null
          rule_id?: string | null
          severity: string
          status?: string
          title: string
        }
        Update: {
          created_at?: string
          event_id?: string | null
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          org_id?: string
          project_id?: string
          resolved_at?: string | null
          rule_id?: string | null
          severity?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "alerts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "security_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alerts_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "detection_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          last_used_at: string | null
          name: string
          org_id: string
          prefix: string
          project_id: string
          revoked_at: string | null
          scopes: string[]
          secret_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name: string
          org_id: string
          prefix: string
          project_id: string
          revoked_at?: string | null
          scopes?: string[]
          secret_hash: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name?: string
          org_id?: string
          prefix?: string
          project_id?: string
          revoked_at?: string | null
          scopes?: string[]
          secret_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_keys_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      app_users: {
        Row: {
          ban_reason: string | null
          banned_until: string | null
          created_at: string
          email: string | null
          external_id: string
          first_seen: string
          id: string
          last_seen: string
          notes: string | null
          org_id: string
          project_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ban_reason?: string | null
          banned_until?: string | null
          created_at?: string
          email?: string | null
          external_id: string
          first_seen?: string
          id?: string
          last_seen?: string
          notes?: string | null
          org_id: string
          project_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          ban_reason?: string | null
          banned_until?: string | null
          created_at?: string
          email?: string | null
          external_id?: string
          first_seen?: string
          id?: string
          last_seen?: string
          notes?: string | null
          org_id?: string
          project_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_users_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_users_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          org_id: string
          project_id: string | null
          resource_id: string | null
          resource_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          org_id: string
          project_id?: string | null
          resource_id?: string | null
          resource_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          org_id?: string
          project_id?: string | null
          resource_id?: string | null
          resource_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_feedback: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          org_id: string | null
          page: string | null
          project_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          message: string
          org_id?: string | null
          page?: string | null
          project_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          org_id?: string | null
          page?: string | null
          project_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "beta_feedback_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_feedback_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      detection_rules: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          name: string
          org_id: string
          project_id: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name: string
          org_id: string
          project_id?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          name?: string
          org_id?: string
          project_id?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "detection_rules_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "detection_rules_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_actions: {
        Row: {
          action: string
          actor_id: string | null
          app_user_id: string
          created_at: string
          expires_at: string | null
          id: string
          org_id: string
          project_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          app_user_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          org_id: string
          project_id: string
          reason?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          app_user_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          org_id?: string
          project_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "moderation_actions_app_user_id_fkey"
            columns: ["app_user_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          alert_id: string | null
          attempts: number
          channel: string
          claimed_at: string | null
          created_at: string
          id: string
          last_error: string | null
          org_id: string
          project_id: string
          response_code: number | null
          sent_at: string | null
          status: string
          webhook_id: string | null
        }
        ComputedFields: never
        Insert: {
          alert_id?: string | null
          attempts?: number
          channel: string
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          org_id: string
          project_id: string
          response_code?: number | null
          sent_at?: string | null
          status?: string
          webhook_id?: string | null
        }
        Update: {
          alert_id?: string | null
          attempts?: number
          channel?: string
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          org_id?: string
          project_id?: string
          response_code?: number | null
          sent_at?: string | null
          status?: string
          webhook_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_webhook_id_fkey"
            columns: ["webhook_id"]
            isOneToOne: false
            referencedRelation: "webhooks"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          email_enabled: boolean
          min_severity: string
          org_id: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          min_severity?: string
          org_id: string
          project_id: string
          updated_at?: string
        }
        Update: {
          email_enabled?: boolean
          min_severity?: string
          org_id?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_preferences_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      org_members: {
        Row: {
          created_at: string
          org_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          org_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          org_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          created_at: string
          environment: string
          id: string
          last_event_at: string | null
          name: string
          org_id: string
          retention_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment: string
          id?: string
          last_event_at?: string | null
          name: string
          org_id: string
          retention_days?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          environment?: string
          id?: string
          last_event_at?: string | null
          name?: string
          org_id?: string
          retention_days?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_buckets: {
        Row: {
          bucket_key: string
          hits: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          hits?: number
          window_start: string
        }
        Update: {
          bucket_key?: string
          hits?: number
          window_start?: string
        }
        Relationships: []
      }
      security_events: {
        Row: {
          api_key_id: string | null
          attempts: number
          claimed_at: string | null
          created_at: string
          dedupe_key: string | null
          id: string
          last_error: string | null
          occurred_at: string
          org_id: string
          payload: NonNullable<Json>
          processed_at: string | null
          project_id: string
          received_at: string
          severity: string
          source: NonNullable<Json>
          status: string
          type: string
        }
        ComputedFields: never
        Insert: {
          api_key_id?: string | null
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          last_error?: string | null
          occurred_at?: string
          org_id: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          project_id: string
          received_at?: string
          severity: string
          source?: NonNullable<Json>
          status?: string
          type: string
        }
        Update: {
          api_key_id?: string | null
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          last_error?: string | null
          occurred_at?: string
          org_id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          project_id?: string
          received_at?: string
          severity?: string
          source?: NonNullable<Json>
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "security_events_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notification_preferences: {
        Row: {
          email_enabled: boolean
          min_severity: string
          org_id: string
          project_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          min_severity?: string
          org_id: string
          project_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          email_enabled?: boolean
          min_severity?: string
          org_id?: string
          project_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_notification_preferences_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_notification_preferences_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      webhooks: {
        Row: {
          created_at: string
          created_by: string | null
          enabled: boolean
          events: string[]
          id: string
          org_id: string
          project_id: string
          secret: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          events?: string[]
          id?: string
          org_id: string
          project_id: string
          secret: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          events?: string[]
          id?: string
          org_id?: string
          project_id?: string
          secret?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhooks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhooks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      worker_runs: {
        Row: {
          alerts: number
          claimed: number
          error: string | null
          failed: number
          finished_at: string | null
          id: string
          notifications_failed: number
          notifications_sent: number
          processed: number
          started_at: string
        }
        ComputedFields: never
        Insert: {
          alerts?: number
          claimed?: number
          error?: string | null
          failed?: number
          finished_at?: string | null
          id?: string
          notifications_failed?: number
          notifications_sent?: number
          processed?: number
          started_at?: string
        }
        Update: {
          alerts?: number
          claimed?: number
          error?: string | null
          failed?: number
          finished_at?: string | null
          id?: string
          notifications_failed?: number
          notifications_sent?: number
          processed?: number
          started_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      api_key_scopes_valid: { Args: { p_scopes: string[] }; Returns: boolean }
      app_user_is_banned: {
        Args: { p_banned_until: string; p_status: string }
        Returns: boolean
      }
      claim_security_events: {
        Args: { p_limit: number; p_project_id?: string }
        Returns: {
          api_key_id: string | null
          attempts: number
          claimed_at: string | null
          created_at: string
          dedupe_key: string | null
          id: string
          last_error: string | null
          occurred_at: string
          org_id: string
          payload: NonNullable<Json>
          processed_at: string | null
          project_id: string
          received_at: string
          severity: string
          source: NonNullable<Json>
          status: string
          type: string
        }[]
        SetofOptions: {
          from: "*"
          to: "security_events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_event_processing: {
        Args: { p_error?: string; p_event_id: string; p_status: string }
        Returns: undefined
      }
      complete_events_batch: { Args: { p_results: Json }; Returns: number }
      create_api_key: {
        Args: {
          p_expires_at?: string
          p_name: string
          p_project_id: string
          p_scopes?: string[]
        }
        Returns: Json
      }
      create_detection_rule: {
        Args: {
          p_config?: Json
          p_enabled?: boolean
          p_name: string
          p_project_id: string
          p_type: string
        }
        Returns: string
      }
      create_project: {
        Args: { p_environment: string; p_name: string }
        Returns: string
      }
      create_webhook: {
        Args: { p_events?: string[]; p_project_id: string; p_url: string }
        Returns: Json
      }
      delete_detection_rule: { Args: { p_rule_id: string }; Returns: undefined }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      delete_project: { Args: { p_project_id: string }; Returns: undefined }
      delete_webhook: { Args: { p_webhook_id: string }; Returns: undefined }
      detection_rule_config_valid: {
        Args: { p_config: Json; p_type: string }
        Returns: boolean
      }
      detection_rule_input_valid: {
        Args: { p_config: Json; p_name: string; p_type: string }
        Returns: boolean
      }
      expire_app_user_bans: { Args: { p_project_id: string }; Returns: number }
      get_user_status: {
        Args: { p_external_id: string; p_prefix: string; p_secret: string }
        Returns: Json
      }
      ingest_event: {
        Args: {
          p_dedupe_key?: string
          p_occurred_at?: string
          p_payload?: Json
          p_prefix: string
          p_secret: string
          p_severity: string
          p_source?: Json
          p_type: string
        }
        Returns: string
      }
      is_org_member: { Args: { p_org_id: string }; Returns: boolean }
      public_status: { Args: Record<PropertyKey, never>; Returns: Json }
      purge_project_events: {
        Args: { p_dry_run?: boolean; p_limit?: number; p_project_id: string }
        Returns: Json
      }
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: Json
      }
      rename_project: {
        Args: { p_name: string; p_project_id: string }
        Returns: undefined
      }
      revoke_api_key: { Args: { p_key_id: string }; Returns: undefined }
      rotate_webhook_secret: { Args: { p_webhook_id: string }; Returns: string }
      set_alert_status: {
        Args: { p_alert_id: string; p_status: string }
        Returns: undefined
      }
      set_notification_preferences: {
        Args: {
          p_email_enabled: boolean
          p_min_severity: string
          p_project_id: string
        }
        Returns: undefined
      }
      set_project_retention: {
        Args: { p_project_id: string; p_retention_days: number }
        Returns: undefined
      }
      set_user_ban: {
        Args: {
          p_action: string
          p_expires_at?: string
          p_external_id: string
          p_project_id: string
          p_reason?: string
        }
        Returns: undefined
      }
      set_user_note: {
        Args: { p_external_id: string; p_note: string; p_project_id: string }
        Returns: undefined
      }
      set_user_notification_pref: {
        Args: {
          p_email_enabled: boolean
          p_min_severity: string
          p_project_id: string
        }
        Returns: undefined
      }
      submit_beta_feedback: {
        Args: {
          p_kind: string
          p_message: string
          p_page?: string
          p_project_id?: string
        }
        Returns: string
      }
      sync_app_user: {
        Args: {
          p_email?: string
          p_external_id: string
          p_prefix: string
          p_secret: string
        }
        Returns: Json
      }
      sync_app_user_from_event: {
        Args: {
          p_org_id: string
          p_payload: Json
          p_project_id: string
          p_seen_at: string
        }
        Returns: undefined
      }
      update_detection_rule: {
        Args: {
          p_config: Json
          p_enabled: boolean
          p_name: string
          p_rule_id: string
          p_type: string
        }
        Returns: undefined
      }
      update_webhook: {
        Args: {
          p_enabled?: boolean
          p_events?: string[]
          p_url?: string
          p_webhook_id: string
        }
        Returns: undefined
      }
      validate_api_key: {
        Args: { p_prefix: string; p_secret: string }
        Returns: {
          key_id: string
          org_id: string
          project_id: string
          scopes: string[]
        }[]
      }
      webhook_input_valid: {
        Args: { p_events: string[]; p_url: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
