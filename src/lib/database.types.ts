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
      admin_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          after: Json | null
          at: string
          before: Json | null
          id: number
          row_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: never
          row_id: string
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: never
          row_id?: string
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      badges: {
        Row: {
          category: string
          created_at: string
          ends_on: string | null
          how: NonNullable<Json>
          icon: string
          id: string
          name: NonNullable<Json>
          points: number
          position: number
          quest_id: string | null
          rule: string
          slug: string
          starts_on: string | null
          status: string
          testers_only: boolean
          theme_id: string | null
          threshold: number
          tone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          ends_on?: string | null
          how: NonNullable<Json>
          icon: string
          id?: string
          name: NonNullable<Json>
          points?: number
          position?: number
          quest_id?: string | null
          rule: string
          slug: string
          starts_on?: string | null
          status?: string
          testers_only?: boolean
          theme_id?: string | null
          threshold?: number
          tone?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          ends_on?: string | null
          how?: NonNullable<Json>
          icon?: string
          id?: string
          name?: NonNullable<Json>
          points?: number
          position?: number
          quest_id?: string | null
          rule?: string
          slug?: string
          starts_on?: string | null
          status?: string
          testers_only?: boolean
          theme_id?: string | null
          threshold?: number
          tone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "badges_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "badges_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "quest_themes"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_photos: {
        Row: {
          bike_id: string
          created_at: string
          height: number | null
          id: string
          owner_id: string
          path: string
          position: number
          width: number | null
        }
        ComputedFields: never
        Insert: {
          bike_id: string
          created_at?: string
          height?: number | null
          id?: string
          owner_id?: string
          path: string
          position: number
          width?: number | null
        }
        Update: {
          bike_id?: string
          created_at?: string
          height?: number | null
          id?: string
          owner_id?: string
          path?: string
          position?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bike_photos_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bike_photos_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bike_service_items: {
        Row: {
          bike_id: string
          created_at: string
          id: string
          interval_km: number | null
          interval_months: number | null
          kind: string
          last_done_km: number | null
          last_done_on: string | null
          name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bike_id: string
          created_at?: string
          id?: string
          interval_km?: number | null
          interval_months?: number | null
          kind: string
          last_done_km?: number | null
          last_done_on?: string | null
          name?: string | null
          updated_at?: string
        }
        Update: {
          bike_id?: string
          created_at?: string
          id?: string
          interval_km?: number | null
          interval_months?: number | null
          kind?: string
          last_done_km?: number | null
          last_done_on?: string | null
          name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bike_service_items_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
        ]
      }
      bikes: {
        Row: {
          cc: number | null
          created_at: string
          id: string
          is_main: boolean
          manufacturer: string | null
          model: string
          owner_id: string
          type: string | null
        }
        ComputedFields: never
        Insert: {
          cc?: number | null
          created_at?: string
          id?: string
          is_main?: boolean
          manufacturer?: string | null
          model: string
          owner_id?: string
          type?: string | null
        }
        Update: {
          cc?: number | null
          created_at?: string
          id?: string
          is_main?: boolean
          manufacturer?: string | null
          model?: string
          owner_id?: string
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bikes_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      challenge_members: {
        Row: {
          answered_at: string | null
          challenge_id: string
          completed_at: string | null
          created_at: string
          invited_by: string | null
          rider_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          challenge_id: string
          completed_at?: string | null
          created_at?: string
          invited_by?: string | null
          rider_id: string
          status?: string
        }
        Update: {
          answered_at?: string | null
          challenge_id?: string
          completed_at?: string | null
          created_at?: string
          invited_by?: string | null
          rider_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenge_members_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenge_members_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenge_members_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      challenges: {
        Row: {
          bonus_points: number
          created_at: string
          created_by: string | null
          ends_at: string
          id: string
          kind: string
          quest_id: string
          starts_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          bonus_points?: number
          created_at?: string
          created_by?: string | null
          ends_at: string
          id?: string
          kind?: string
          quest_id: string
          starts_at?: string
          status?: string
        }
        Update: {
          bonus_points?: number
          created_at?: string
          created_by?: string | null
          ends_at?: string
          id?: string
          kind?: string
          quest_id?: string
          starts_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "challenges_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "challenges_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      checkins: {
        Row: {
          accuracy_m: number
          checkpoint_id: string
          created_at: string
          distance_m: number
          flags: string[]
          id: string
          photo_due_by: string
          photo_path: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rider_id: string
          run_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m: number
          checkpoint_id: string
          created_at?: string
          distance_m: number
          flags?: string[]
          id?: string
          photo_due_by: string
          photo_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id: string
          run_id: string
          status?: string
        }
        Update: {
          accuracy_m?: number
          checkpoint_id?: string
          created_at?: string
          distance_m?: number
          flags?: string[]
          id?: string
          photo_due_by?: string
          photo_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rider_id?: string
          run_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "checkins_checkpoint_id_fkey"
            columns: ["checkpoint_id"]
            isOneToOne: false
            referencedRelation: "quest_checkpoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "quest_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_reads: {
        Row: {
          conversation_id: string
          last_read_at: string | null
          muted: boolean
          rider_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          last_read_at?: string | null
          muted?: boolean
          rider_id: string
        }
        Update: {
          conversation_id?: string
          last_read_at?: string | null
          muted?: boolean
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_reads_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_reads_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          group_id: string | null
          id: string
          kind: string
          last_message_at: string | null
          rider_a: string | null
          rider_b: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id?: string | null
          id?: string
          kind: string
          last_message_at?: string | null
          rider_a?: string | null
          rider_b?: string | null
        }
        Update: {
          created_at?: string
          group_id?: string | null
          id?: string
          kind?: string
          last_message_at?: string | null
          rider_a?: string | null
          rider_b?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: true
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_rider_a_fkey"
            columns: ["rider_a"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_rider_b_fkey"
            columns: ["rider_b"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_contacts: {
        Row: {
          created_at: string
          id: string
          language: string
          name: string
          notice_opened_at: string | null
          opted_out_at: string | null
          owner_id: string
          phone: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          language?: string
          name: string
          notice_opened_at?: string | null
          opted_out_at?: string | null
          owner_id: string
          phone?: string | null
          token: string
        }
        Update: {
          created_at?: string
          id?: string
          language?: string
          name?: string
          notice_opened_at?: string | null
          opted_out_at?: string | null
          owner_id?: string
          phone?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_contacts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goal_pauses: {
        Row: {
          created_at: string
          from_on: string
          id: number
          rider_id: string
          until_on: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_on: string
          id?: never
          rider_id: string
          until_on?: string | null
        }
        Update: {
          created_at?: string
          from_on?: string
          id?: never
          rider_id?: string
          until_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goal_pauses_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          asked_at: string | null
          created_at: string
          group_id: string
          invited_by: string | null
          joined_at: string | null
          rider_id: string
          role: string
          status: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          asked_at?: string | null
          created_at?: string
          group_id: string
          invited_by?: string | null
          joined_at?: string | null
          rider_id: string
          role?: string
          status: string
          withdrawn_at?: string | null
        }
        Update: {
          asked_at?: string | null
          created_at?: string
          group_id?: string
          invited_by?: string | null
          joined_at?: string | null
          rider_id?: string
          role?: string
          status?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          closed_reason: string | null
          created_at: string
          description: string | null
          id: string
          join_mode: string
          name: string
          pending_from: string | null
          pending_join_mode: string | null
          photo_path: string | null
          region: string
          status: string
        }
        ComputedFields: never
        Insert: {
          closed_reason?: string | null
          created_at?: string
          description?: string | null
          id?: string
          join_mode?: string
          name: string
          pending_from?: string | null
          pending_join_mode?: string | null
          photo_path?: string | null
          region: string
          status?: string
        }
        Update: {
          closed_reason?: string | null
          created_at?: string
          description?: string | null
          id?: string
          join_mode?: string
          name?: string
          pending_from?: string | null
          pending_join_mode?: string | null
          photo_path?: string | null
          region?: string
          status?: string
        }
        Relationships: []
      }
      kin_invites: {
        Row: {
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          inviter_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          expires_at?: string
          id?: string
          inviter_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          inviter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kin_invites_inviter_id_fkey"
            columns: ["inviter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kin_links: {
        Row: {
          accepted_at: string | null
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          status?: string
        }
        Update: {
          accepted_at?: string | null
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "kin_links_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kin_links_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kin_requests: {
        Row: {
          answered_at: string | null
          created_at: string
          id: string
          recipient_id: string
          sender_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          created_at?: string
          id?: string
          recipient_id: string
          sender_id: string
          status?: string
        }
        Update: {
          answered_at?: string | null
          created_at?: string
          id?: string
          recipient_id?: string
          sender_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "kin_requests_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kin_requests_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string | null
          conversation_id: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: number
          kind: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: never
          kind?: string
          sender_id: string
        }
        Update: {
          body?: string | null
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: never
          kind?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_prefs: {
        Row: {
          friends: boolean
          garage: boolean
          groups: boolean
          only_safety_while_riding: boolean
          ride_outs: boolean
          rider_id: string
          time_zone: string
        }
        ComputedFields: never
        Insert: {
          friends?: boolean
          garage?: boolean
          groups?: boolean
          only_safety_while_riding?: boolean
          ride_outs?: boolean
          rider_id: string
          time_zone?: string
        }
        Update: {
          friends?: boolean
          garage?: boolean
          groups?: boolean
          only_safety_while_riding?: boolean
          ride_outs?: boolean
          rider_id?: string
          time_zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_prefs_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          challenge_id: string | null
          created_at: string
          destination_name: string | null
          group_id: string | null
          held: boolean
          id: string
          kind: string
          note: string | null
          quest_id: string | null
          read_at: string | null
          report_id: string | null
          ride_out_id: string | null
          rider_id: string
          service_item_id: string | null
          sos_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          challenge_id?: string | null
          created_at?: string
          destination_name?: string | null
          group_id?: string | null
          held?: boolean
          id?: string
          kind: string
          note?: string | null
          quest_id?: string | null
          read_at?: string | null
          report_id?: string | null
          ride_out_id?: string | null
          rider_id: string
          service_item_id?: string | null
          sos_id?: string | null
        }
        Update: {
          actor_id?: string | null
          challenge_id?: string | null
          created_at?: string
          destination_name?: string | null
          group_id?: string | null
          held?: boolean
          id?: string
          kind?: string
          note?: string | null
          quest_id?: string | null
          read_at?: string | null
          report_id?: string | null
          ride_out_id?: string | null
          rider_id?: string
          service_item_id?: string | null
          sos_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_ride_out_id_fkey"
            columns: ["ride_out_id"]
            isOneToOne: false
            referencedRelation: "ride_outs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_service_item_id_fkey"
            columns: ["service_item_id"]
            isOneToOne: false
            referencedRelation: "bike_service_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_sos_id_fkey"
            columns: ["sos_id"]
            isOneToOne: false
            referencedRelation: "sos_events"
            referencedColumns: ["id"]
          },
        ]
      }
      odometer_readings: {
        Row: {
          bike_id: string
          id: string
          km: number
          read_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          bike_id: string
          id?: string
          km: number
          read_at?: string
          source?: string
        }
        Update: {
          bike_id?: string
          id?: string
          km?: number
          read_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "odometer_readings_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
        ]
      }
      official_challenge_riders: {
        Row: {
          challenge_id: string
          completed_at: string | null
          joined_at: string
          rider_id: string
        }
        ComputedFields: never
        Insert: {
          challenge_id: string
          completed_at?: string | null
          joined_at?: string
          rider_id: string
        }
        Update: {
          challenge_id?: string
          completed_at?: string | null
          joined_at?: string
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "official_challenge_riders_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "official_challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "official_challenge_riders_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      official_challenges: {
        Row: {
          badge_id: string | null
          created_at: string
          ends_on: string
          goal: string
          goal_value: number
          id: string
          partner_id: string | null
          points: number
          slug: string
          starts_on: string
          status: string
          testers_only: boolean
          summary: NonNullable<Json>
          theme_id: string | null
          title: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          badge_id?: string | null
          created_at?: string
          ends_on: string
          goal: string
          goal_value: number
          id?: string
          partner_id?: string | null
          points?: number
          slug: string
          starts_on: string
          status?: string
          testers_only?: boolean
          summary: NonNullable<Json>
          theme_id?: string | null
          title: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          badge_id?: string | null
          created_at?: string
          ends_on?: string
          goal?: string
          goal_value?: number
          id?: string
          partner_id?: string | null
          points?: number
          slug?: string
          starts_on?: string
          status?: string
          testers_only?: boolean
          summary?: NonNullable<Json>
          theme_id?: string | null
          title?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "official_challenges_badge_id_fkey"
            columns: ["badge_id"]
            isOneToOne: false
            referencedRelation: "badges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "official_challenges_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "official_challenges_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "quest_themes"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_categories: {
        Row: {
          cover_path: string | null
          created_at: string
          hidden: boolean
          icon: string
          name: NonNullable<Json>
          osm_kind: string | null
          position: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_path?: string | null
          created_at?: string
          hidden?: boolean
          icon: string
          name: NonNullable<Json>
          osm_kind?: string | null
          position: number
          slug: string
          updated_at?: string
        }
        Update: {
          cover_path?: string | null
          created_at?: string
          hidden?: boolean
          icon?: string
          name?: NonNullable<Json>
          osm_kind?: string | null
          position?: number
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      partner_locations: {
        Row: {
          address: string
          created_at: string
          id: string
          location: unknown
          name: Json | null
          opening_hours: Json | null
          partner_id: string
          updated_at: string
          lat: number | null
          lng: number | null
        }
        ComputedFields: "lat" | "lng"
        Insert: {
          address: string
          created_at?: string
          id?: string
          location: unknown
          name?: Json | null
          opening_hours?: Json | null
          partner_id: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          id?: string
          location?: unknown
          name?: Json | null
          opening_hours?: Json | null
          partner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_locations_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          category: string
          cover_path: string | null
          created_at: string
          description: NonNullable<Json>
          email: string | null
          id: string
          languages: string[]
          logo_path: string | null
          name: string
          phone: string | null
          photo_paths: string[]
          sponsored: boolean
          status: string
          testers_only: boolean
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          cover_path?: string | null
          created_at?: string
          description?: NonNullable<Json>
          email?: string | null
          id?: string
          languages?: string[]
          logo_path?: string | null
          name: string
          phone?: string | null
          photo_paths?: string[]
          sponsored?: boolean
          status?: string
          testers_only?: boolean
          updated_at?: string
          website?: string | null
        }
        Update: {
          category?: string
          cover_path?: string | null
          created_at?: string
          description?: NonNullable<Json>
          email?: string | null
          id?: string
          languages?: string[]
          logo_path?: string | null
          name?: string
          phone?: string | null
          photo_paths?: string[]
          sponsored?: boolean
          status?: string
          testers_only?: boolean
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partners_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "partner_categories"
            referencedColumns: ["slug"]
          },
        ]
      }
      points_ledger: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: number
          kind: string
          note: string | null
          reverses: number | null
          rider_id: string
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: never
          kind: string
          note?: string | null
          reverses?: number | null
          rider_id: string
          source_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: never
          kind?: string
          note?: string | null
          reverses?: number | null
          rider_id?: string
          source_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "points_ledger_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_reverses_fkey"
            columns: ["reverses"]
            isOneToOne: false
            referencedRelation: "points_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          age_confirmed_at: string | null
          avatar_path: string | null
          bikes_visibility: string
          created_at: string
          direct_messages: boolean
          display_name: string | null
          find_me_asked_at: string | null
          findable_by: string
          handle: string
          handle_changed_at: string | null
          hide_ride_ends: boolean
          id: string
          is_verified_rider: boolean
          language: string
          last_location: unknown
          last_location_at: string | null
          location_visibility: string
          phone_verified: boolean
          profile_visibility: string
          quest_progress_visibility: string
          rides_visibility: string
          units: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          age_confirmed_at?: string | null
          avatar_path?: string | null
          bikes_visibility?: string
          created_at?: string
          direct_messages?: boolean
          display_name?: string | null
          find_me_asked_at?: string | null
          findable_by?: string
          handle: string
          handle_changed_at?: string | null
          hide_ride_ends?: boolean
          id: string
          is_verified_rider?: boolean
          language?: string
          last_location?: unknown
          last_location_at?: string | null
          location_visibility?: string
          phone_verified?: boolean
          profile_visibility?: string
          quest_progress_visibility?: string
          rides_visibility?: string
          units?: string
          updated_at?: string
        }
        Update: {
          age_confirmed_at?: string | null
          avatar_path?: string | null
          bikes_visibility?: string
          created_at?: string
          direct_messages?: boolean
          display_name?: string | null
          find_me_asked_at?: string | null
          findable_by?: string
          handle?: string
          handle_changed_at?: string | null
          hide_ride_ends?: boolean
          id?: string
          is_verified_rider?: boolean
          language?: string
          last_location?: unknown
          last_location_at?: string | null
          location_visibility?: string
          phone_verified?: boolean
          profile_visibility?: string
          quest_progress_visibility?: string
          rides_visibility?: string
          units?: string
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          language: string
          last_ok_at: string | null
          p256dh: string
          rider_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          language?: string
          last_ok_at?: string | null
          p256dh: string
          rider_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          language?: string
          last_ok_at?: string | null
          p256dh?: string
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_checkpoints: {
        Row: {
          created_at: string
          hint: Json | null
          id: string
          location: unknown
          name: NonNullable<Json>
          photo_rule: NonNullable<Json>
          position: number
          quest_id: string
          radius_m: number
          updated_at: string
          lat: number | null
          lng: number | null
        }
        ComputedFields: "lat" | "lng"
        Insert: {
          created_at?: string
          hint?: Json | null
          id?: string
          location: unknown
          name: NonNullable<Json>
          photo_rule: NonNullable<Json>
          position: number
          quest_id: string
          radius_m?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          hint?: Json | null
          id?: string
          location?: unknown
          name?: NonNullable<Json>
          photo_rule?: NonNullable<Json>
          position?: number
          quest_id?: string
          radius_m?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_checkpoints_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_runs: {
        Row: {
          completed_at: string | null
          id: string
          quest_id: string
          review: string
          review_note: string | null
          rider_id: string
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          id?: string
          quest_id: string
          review?: string
          review_note?: string | null
          rider_id: string
          started_at?: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          id?: string
          quest_id?: string
          review?: string
          review_note?: string | null
          rider_id?: string
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_runs_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_runs_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_themes: {
        Row: {
          created_at: string
          icon: string
          id: string
          name: NonNullable<Json>
          position: number
          slug: string
          status: string
          testers_only: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          icon: string
          id?: string
          name: NonNullable<Json>
          position?: number
          slug: string
          status?: string
          testers_only?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          name?: NonNullable<Json>
          position?: number
          slug?: string
          status?: string
          testers_only?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      quests: {
        Row: {
          available_from: string | null
          available_until: string | null
          beginner_friendly: boolean
          cover_path: string | null
          created_at: string
          difficulty: string
          id: string
          in_order: boolean
          kind: string
          partner_id: string | null
          points: number
          published_at: string | null
          replaces: string | null
          route: unknown
          route_km: number | null
          status: string
          summary: NonNullable<Json>
          testers_only: boolean
          theme_id: string | null
          title: NonNullable<Json>
          updated_at: string
          route_line: Json | null
        }
        ComputedFields: "route_line"
        Insert: {
          available_from?: string | null
          available_until?: string | null
          beginner_friendly?: boolean
          cover_path?: string | null
          created_at?: string
          difficulty?: string
          id?: string
          in_order?: boolean
          kind: string
          partner_id?: string | null
          points?: number
          published_at?: string | null
          replaces?: string | null
          route?: unknown
          route_km?: number | null
          status?: string
          summary?: NonNullable<Json>
          testers_only?: boolean
          theme_id?: string | null
          title?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          available_from?: string | null
          available_until?: string | null
          beginner_friendly?: boolean
          cover_path?: string | null
          created_at?: string
          difficulty?: string
          id?: string
          in_order?: boolean
          kind?: string
          partner_id?: string | null
          points?: number
          published_at?: string | null
          replaces?: string | null
          route?: unknown
          route_km?: number | null
          status?: string
          summary?: NonNullable<Json>
          testers_only?: boolean
          theme_id?: string | null
          title?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quests_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quests_replaces_fkey"
            columns: ["replaces"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quests_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "quest_themes"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          action: string | null
          context: string
          context_id: string | null
          created_at: string
          evidence: Json | null
          handled_at: string | null
          handled_by: string | null
          id: string
          note: string | null
          reason: string
          reporter_id: string | null
          status: string
          target_rider_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          context: string
          context_id?: string | null
          created_at?: string
          evidence?: Json | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          note?: string | null
          reason: string
          reporter_id?: string | null
          status?: string
          target_rider_id: string
        }
        Update: {
          action?: string | null
          context?: string
          context_id?: string | null
          created_at?: string
          evidence?: Json | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          note?: string | null
          reason?: string
          reporter_id?: string | null
          status?: string
          target_rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_target_rider_id_fkey"
            columns: ["target_rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_goals: {
        Row: {
          day_km: number | null
          rider_id: string
          updated_at: string
          week_days: number | null
          week_km: number | null
        }
        ComputedFields: never
        Insert: {
          day_km?: number | null
          rider_id: string
          updated_at?: string
          week_days?: number | null
          week_km?: number | null
        }
        Update: {
          day_km?: number | null
          rider_id?: string
          updated_at?: string
          week_days?: number | null
          week_km?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ride_goals_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_meeting_points: {
        Row: {
          meeting_name: string
          meeting_point: unknown
          ride_out_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          meeting_name: string
          meeting_point: unknown
          ride_out_id: string
          updated_at?: string
        }
        Update: {
          meeting_name?: string
          meeting_point?: unknown
          ride_out_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_meeting_points_ride_out_id_fkey"
            columns: ["ride_out_id"]
            isOneToOne: true
            referencedRelation: "ride_outs"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_members: {
        Row: {
          bike_id: string | null
          created_at: string
          decided_at: string | null
          plan_confirmed_at: string | null
          ride_out_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_id?: string | null
          created_at?: string
          decided_at?: string | null
          plan_confirmed_at?: string | null
          ride_out_id: string
          status?: string
          user_id: string
        }
        Update: {
          bike_id?: string | null
          created_at?: string
          decided_at?: string | null
          plan_confirmed_at?: string | null
          ride_out_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_members_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_members_ride_out_id_fkey"
            columns: ["ride_out_id"]
            isOneToOne: false
            referencedRelation: "ride_outs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_outs: {
        Row: {
          cancelled_at: string | null
          created_at: string
          departs_at: string
          destination: unknown
          destination_name: string
          group_id: string | null
          id: string
          kind: string
          leader_bike_id: string | null
          leader_id: string
          learners_welcome: boolean
          max_riders: number
          meeting_area: unknown
          note: string | null
          pace: string
          plan_changed_at: string | null
          returns_at: string | null
          start_town: string | null
          start_town_near: boolean | null
          status: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          departs_at: string
          destination?: unknown
          destination_name: string
          group_id?: string | null
          id?: string
          kind?: string
          leader_bike_id?: string | null
          leader_id: string
          learners_welcome?: boolean
          max_riders?: number
          meeting_area?: unknown
          note?: string | null
          pace?: string
          plan_changed_at?: string | null
          returns_at?: string | null
          start_town?: string | null
          start_town_near?: boolean | null
          status?: string
          visibility?: string
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          departs_at?: string
          destination?: unknown
          destination_name?: string
          group_id?: string | null
          id?: string
          kind?: string
          leader_bike_id?: string | null
          leader_id?: string
          learners_welcome?: boolean
          max_riders?: number
          meeting_area?: unknown
          note?: string | null
          pace?: string
          plan_changed_at?: string | null
          returns_at?: string | null
          start_town?: string | null
          start_town_near?: boolean | null
          status?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_outs_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_outs_leader_bike_id_fkey"
            columns: ["leader_bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_outs_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_badges: {
        Row: {
          badge_id: string
          earned_at: string
          rider_id: string
          seen_at: string | null
        }
        ComputedFields: never
        Insert: {
          badge_id: string
          earned_at?: string
          rider_id: string
          seen_at?: string | null
        }
        Update: {
          badge_id?: string
          earned_at?: string
          rider_id?: string
          seen_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rider_badges_badge_id_fkey"
            columns: ["badge_id"]
            isOneToOne: false
            referencedRelation: "badges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_badges_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rider_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rider_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rider_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rides: {
        Row: {
          bike_id: string | null
          created_at: string
          distance_m: number | null
          ended_at: string | null
          ended_by: string | null
          flags: string[]
          gaps: Json | null
          id: string
          moving_s: number | null
          rider_id: string
          started_at: string
          status: string
          track: unknown
          track_until: string | null
          unrecorded_s: number | null
        }
        ComputedFields: never
        Insert: {
          bike_id?: string | null
          created_at?: string
          distance_m?: number | null
          ended_at?: string | null
          ended_by?: string | null
          flags?: string[]
          gaps?: Json | null
          id: string
          moving_s?: number | null
          rider_id: string
          started_at: string
          status?: string
          track?: unknown
          track_until?: string | null
          unrecorded_s?: number | null
        }
        Update: {
          bike_id?: string | null
          created_at?: string
          distance_m?: number | null
          ended_at?: string | null
          ended_by?: string | null
          flags?: string[]
          gaps?: Json | null
          id?: string
          moving_s?: number | null
          rider_id?: string
          started_at?: string
          status?: string
          track?: unknown
          track_until?: string | null
          unrecorded_s?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rides_bike_id_fkey"
            columns: ["bike_id"]
            isOneToOne: false
            referencedRelation: "bikes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      riding_sessions: {
        Row: {
          ended_at: string | null
          ends_at: string
          held_messages: number
          held_other: number
          id: string
          recording_seen_at: string | null
          ride_out_id: string | null
          rider_id: string
          source: string
          started_at: string
          summary_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          ended_at?: string | null
          ends_at: string
          held_messages?: number
          held_other?: number
          id?: string
          recording_seen_at?: string | null
          ride_out_id?: string | null
          rider_id: string
          source: string
          started_at?: string
          summary_sent_at?: string | null
        }
        Update: {
          ended_at?: string | null
          ends_at?: string
          held_messages?: number
          held_other?: number
          id?: string
          recording_seen_at?: string | null
          ride_out_id?: string | null
          rider_id?: string
          source?: string
          started_at?: string
          summary_sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "riding_sessions_ride_out_id_fkey"
            columns: ["ride_out_id"]
            isOneToOne: false
            referencedRelation: "ride_outs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riding_sessions_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      road_report_votes: {
        Row: {
          report_id: string
          rider_id: string
          still_there: boolean
          voted_at: string
        }
        ComputedFields: never
        Insert: {
          report_id: string
          rider_id: string
          still_there: boolean
          voted_at?: string
        }
        Update: {
          report_id?: string
          rider_id?: string
          still_there?: boolean
          voted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "road_report_votes_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "road_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "road_report_votes_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      road_reports: {
        Row: {
          confirmed_at: string
          created_at: string
          expires_at: string
          id: string
          kind: string
          location: unknown
          reporter_id: string | null
          status: string
          subtype: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          created_at?: string
          expires_at: string
          id?: string
          kind: string
          location: unknown
          reporter_id?: string | null
          status?: string
          subtype?: string | null
        }
        Update: {
          confirmed_at?: string
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          location?: unknown
          reporter_id?: string | null
          status?: string
          subtype?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "road_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          cover_path: string | null
          created_at: string
          id: string
          kinds: string[]
          learner_friendly: boolean
          line: unknown
          published_at: string | null
          quest_id: string | null
          route_km: number | null
          start_near: boolean | null
          start_town: string | null
          status: string
          summary: NonNullable<Json>
          surface: string
          testers_only: boolean
          title: NonNullable<Json>
          updated_at: string
          route_line: Json | null
          route_sketch: Json | null
        }
        ComputedFields: "route_line" | "route_sketch"
        Insert: {
          cover_path?: string | null
          created_at?: string
          id?: string
          kinds?: string[]
          learner_friendly?: boolean
          line?: unknown
          published_at?: string | null
          quest_id?: string | null
          route_km?: number | null
          start_near?: boolean | null
          start_town?: string | null
          status?: string
          summary?: NonNullable<Json>
          surface?: string
          testers_only?: boolean
          title?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          cover_path?: string | null
          created_at?: string
          id?: string
          kinds?: string[]
          learner_friendly?: boolean
          line?: unknown
          published_at?: string | null
          quest_id?: string | null
          route_km?: number | null
          start_near?: boolean | null
          start_town?: string | null
          status?: string
          summary?: NonNullable<Json>
          surface?: string
          testers_only?: boolean
          title?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "routes_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: true
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_routes: {
        Row: {
          rider_id: string
          route_id: string
          saved_at: string
        }
        ComputedFields: never
        Insert: {
          rider_id?: string
          route_id: string
          saved_at?: string
        }
        Update: {
          rider_id?: string
          route_id?: string
          saved_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_routes_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_routes_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      sos_events: {
        Row: {
          accuracy_m: number | null
          category: string
          created_at: string
          ended_at: string | null
          id: string
          location: unknown
          plus_code: string | null
          rider_id: string
          someone_hurt: boolean
          status: string
          to_contacts: boolean
          urgent: boolean
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          category: string
          created_at?: string
          ended_at?: string | null
          id?: string
          location?: unknown
          plus_code?: string | null
          rider_id: string
          someone_hurt?: boolean
          status?: string
          to_contacts?: boolean
          urgent?: never
        }
        Update: {
          accuracy_m?: number | null
          category?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          location?: unknown
          plus_code?: string | null
          rider_id?: string
          someone_hurt?: boolean
          status?: string
          to_contacts?: boolean
          urgent?: never
        }
        Relationships: [
          {
            foreignKeyName: "sos_events_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sos_friends: {
        Row: {
          created_at: string
          friend_id: string
          opted_out_at: string | null
          rider_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          friend_id: string
          opted_out_at?: string | null
          rider_id: string
        }
        Update: {
          created_at?: string
          friend_id?: string
          opted_out_at?: string | null
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sos_friends_friend_id_fkey"
            columns: ["friend_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sos_friends_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sos_recipients: {
        Row: {
          answer: string | null
          answered_at: string | null
          eta_min: number | null
          notified_at: string
          phones_reached: number
          rider_id: string
          sos_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          answered_at?: string | null
          eta_min?: number | null
          notified_at?: string
          phones_reached?: number
          rider_id: string
          sos_id: string
        }
        Update: {
          answer?: string | null
          answered_at?: string | null
          eta_min?: number | null
          notified_at?: string
          phones_reached?: number
          rider_id?: string
          sos_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sos_recipients_rider_id_fkey"
            columns: ["rider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sos_recipients_sos_id_fkey"
            columns: ["sos_id"]
            isOneToOne: false
            referencedRelation: "sos_events"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abandon_quest: { Args: { quest: string }; Returns: string }
      add_emergency_contact: {
        Args: { language?: string; name: string; phone: string }
        Returns: {
          contact_id: string
          result: string
        }[]
      }
      add_sos_friend: { Args: { friend: string }; Returns: string }
      am_i_last_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      answer_challenge: {
        Args: { accept: boolean; challenge: string }
        Returns: string
      }
      answer_checkin_review: {
        Args: { approve: boolean; reason?: string; run: string }
        Returns: string
      }
      answer_find_me: { Args: { find_me: boolean }; Returns: string }
      answer_group_invite: {
        Args: { accept: boolean; group_id: string }
        Returns: string
      }
      answer_group_reset_review: {
        Args: { reset: string; restore: boolean }
        Returns: string
      }
      answer_help_request: {
        Args: { answer: string; eta_min?: number; sos: string }
        Returns: string
      }
      answer_join_request: {
        Args: { accept: boolean; group_id: string; rider: string }
        Returns: string
      }
      answer_kin_request: {
        Args: { accept: boolean; sender: string }
        Returns: string
      }
      answer_message_removal_review: {
        Args: { removal: string; restore: boolean }
        Returns: string
      }
      answer_request: {
        Args: { accept: boolean; ride_id: string; rider_id: string }
        Returns: string
      }
      answer_review: {
        Args: { lift: boolean; suspension: string }
        Returns: string
      }
      ask_group_reset_review: {
        Args: { note?: string; reset: string }
        Returns: string
      }
      ask_message_removal_review: {
        Args: { note?: string; removal: string }
        Returns: string
      }
      ask_report_review: {
        Args: { note?: string; notification: string }
        Returns: string
      }
      ask_review: { Args: { note?: string }; Returns: string }
      ask_to_join: {
        Args: { group_id: string }
        Returns: {
          ask_again_at: string
          result: string
        }[]
      }
      bike_status: {
        Args: { bike: string }
        Returns: {
          days_left: number
          due: string
          due_km: number
          due_on: string
          estimated_km: number
          item_id: string
          kind: string
          km_left: number
          name: string
          odometer_check: boolean
        }[]
      }
      block_rider: { Args: { rider: string }; Returns: boolean }
      can_message: { Args: { rider: string }; Returns: boolean }
      cancel_ride_out: { Args: { ride_id: string }; Returns: undefined }
      chat_extras: { Args: { conversation: string }; Returns: boolean }
      chat_extras_switches: {
        Args: Record<PropertyKey, never>
        Returns: {
          direct: boolean
          groups: boolean
        }[]
      }
      chat_photo_files_in_use: { Args: { names: string[] }; Returns: number }
      chat_photo_files_to_delete: {
        Args: { batch?: number }
        Returns: {
          name: string
        }[]
      }
      checkin_photo_files_in_use: { Args: { names: string[] }; Returns: number }
      checkin_photo_files_to_delete: {
        Args: { batch?: number }
        Returns: {
          name: string
        }[]
      }
      checkin_review_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          checkins: Json
          display_name: string
          handle: string
          quest_id: string
          quest_points: number
          quest_title: Json
          rider_id: string
          run_id: string
          started_at: string
        }[]
      }
      checkin_reviews_stuck: {
        Args: Record<PropertyKey, never>
        Returns: {
          quest_title: Json
          run_id: string
        }[]
      }
      confirm_age: { Args: Record<PropertyKey, never>; Returns: undefined }
      confirm_plan: { Args: { ride_id: string }; Returns: boolean }
      contact_notice: {
        Args: { contact_token: string }
        Returns: {
          opted_out: boolean
          rider_name: string
        }[]
      }
      contact_notice_opened: { Args: { contact: string }; Returns: undefined }
      conversation_messages: {
        Args: { before?: number; conversation: string; page?: number }
        Returns: {
          avatar_path: string
          body: string
          created_at: string
          deleted_by: string
          display_name: string
          id: number
          kind: string
          mine: boolean
          photo_height: number
          photo_path: string
          photo_preview_path: string
          photo_width: number
          pin_accuracy_m: number
          pin_lat: number
          pin_lng: number
          pin_until: string
          sender_id: string
        }[]
      }
      copy_quest: { Args: { quest: string }; Returns: string }
      create_challenge: {
        Args: { days: number; friends: string[]; quest: string }
        Returns: string
      }
      create_group: {
        Args: {
          description: string
          join_mode?: string
          name: string
          region: string
        }
        Returns: string
      }
      create_kin_invite: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          expires_at: string
        }[]
      }
      delete_message: { Args: { message: number }; Returns: string }
      delete_reported_message: {
        Args: { reason: string; report: string }
        Returns: string
      }
      discard_ride: { Args: { ride: string }; Returns: undefined }
      edit_group: {
        Args: { description: string; group_id: string; name: string }
        Returns: string
      }
      end_riding: { Args: Record<PropertyKey, never>; Returns: undefined }
      end_sos: { Args: Record<PropertyKey, never>; Returns: string }
      find_groups: {
        Args: { in_region?: string; query?: string }
        Returns: {
          description: string
          id: string
          join_mode: string
          members: number
          my_status: string
          name: string
          pending_from: string
          pending_join_mode: string
          photo_path: string
          region: string
        }[]
      }
      finish_checkin: { Args: { checkin: string }; Returns: string }
      finish_ride: {
        Args: {
          bike: string
          ended_at: string
          ended_by: string
          gaps: Json
          moving_s: number
          ride: string
          segments: Json
          started_at: string
        }
        Returns: number
      }
      group_member_list: {
        Args: { group_id: string }
        Returns: {
          asked_at: string
          avatar_path: string
          display_name: string
          handle: string
          joined_at: string
          rider_id: string
          role: string
          status: string
        }[]
      }
      group_page: {
        Args: { group_id: string }
        Returns: {
          ask_again_at: string
          closed_reason: string
          description: string
          id: string
          join_mode: string
          members: number
          my_role: string
          my_status: string
          name: string
          pending_from: string
          pending_join_mode: string
          photo_path: string
          region: string
          status: string
        }[]
      }
      group_ride_outs: {
        Args: { group_id: string }
        Returns: Database["public"]["CompositeTypes"]["ride_out_card"][]
        SetofOptions: {
          from: "*"
          to: "ride_out_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      groups_a_block_ends: {
        Args: { rider: string }
        Returns: {
          group_id: string
          name: string
          who_leaves: string
        }[]
      }
      groups_for_everyone: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      groups_open_to_me: { Args: Record<PropertyKey, never>; Returns: boolean }
      hand_over_group: {
        Args: { group_id: string; rider: string }
        Returns: string
      }
      help_request: {
        Args: { sos: string }
        Returns: {
          accuracy_m: number
          avatar_path: string
          bike_model: string
          category: string
          created_at: string
          display_name: string
          ended_at: string
          id: string
          lat: number
          lng: number
          my_answer: string
          my_eta_min: number
          plus_code: string
          rider_id: string
          status: string
          urgent: boolean
        }[]
      }
      hide_road_report: { Args: { report: string }; Returns: boolean }
      invite_to_group: {
        Args: { group_id: string; rider: string }
        Returns: string
      }
      join_group: { Args: { group_id: string }; Returns: string }
      join_official_challenge: { Args: { challenge: string }; Returns: string }
      kin_suggestions: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["CompositeTypes"]["rider_card"][]
        SetofOptions: {
          from: "*"
          to: "rider_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lat:
        | {
            Args: {
              checkpoint: Omit<
                Database["public"]["Tables"]["quest_checkpoints"]["Row"],
                Database["public"]["Tables"]["quest_checkpoints"]["ComputedFields"]
              >
            }
            Returns: number
          }
        | {
            Args: {
              place: Omit<
                Database["public"]["Tables"]["partner_locations"]["Row"],
                Database["public"]["Tables"]["partner_locations"]["ComputedFields"]
              >
            }
            Returns: number
          }
      leave_challenge: { Args: { challenge: string }; Returns: string }
      leave_group: {
        Args: { group_id: string }
        Returns: {
          ask_again_at: string
          result: string
        }[]
      }
      leave_ride_out: { Args: { ride_id: string }; Returns: boolean }
      lift_suspension: { Args: { rider: string }; Returns: boolean }
      lng:
        | {
            Args: {
              checkpoint: Omit<
                Database["public"]["Tables"]["quest_checkpoints"]["Row"],
                Database["public"]["Tables"]["quest_checkpoints"]["ComputedFields"]
              >
            }
            Returns: number
          }
        | {
            Args: {
              place: Omit<
                Database["public"]["Tables"]["partner_locations"]["Row"],
                Database["public"]["Tables"]["partner_locations"]["ComputedFields"]
              >
            }
            Returns: number
          }
      mark_badges_seen: { Args: Record<PropertyKey, never>; Returns: number }
      mark_notifications_read: {
        Args: { notification?: string }
        Returns: number
      }
      mark_read: { Args: { conversation: string }; Returns: undefined }
      moderate: {
        Args: { action: string; days?: number; reason?: string; report: string }
        Returns: string
      }
      moderation_group_resets: {
        Args: Record<PropertyKey, never>
        Returns: {
          before: string
          created_at: string
          group_id: string
          group_name: string
          id: string
          mine: boolean
          part: string
          reason: string
          review_asked_at: string
          review_note: string
        }[]
      }
      moderation_message_removals: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          created_at: string
          display_name: string
          group_name: string
          handle: string
          id: string
          kind: string
          mine: boolean
          reason: string
          report_id: string
          review_asked_at: string
          review_note: string
          rider_id: string
        }[]
      }
      moderation_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          context: string
          context_id: string
          created_at: string
          decided_by_me: boolean
          display_name: string
          earlier_status: string
          evidence: Json
          handle: string
          handled_reports: number
          id: string
          note: string
          open_reports: number
          reason: string
          review_asked_at: string
          review_note: string
          rider_id: string
          suspended: boolean
          suspended_until: string
          suspensions: number
        }[]
      }
      moderation_suspensions: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          from_at: string
          handle: string
          id: string
          mine: boolean
          reason: string
          review_answer: string
          review_asked_at: string
          review_note: string
          rider_id: string
          until: string
        }[]
      }
      move_meeting_point: {
        Args: {
          meeting_lat: number
          meeting_lng: number
          meeting_name: string
          ride_id: string
          start_town?: string
        }
        Returns: undefined
      }
      move_partner_category: {
        Args: { category: string; up: boolean }
        Returns: boolean
      }
      move_quest_checkpoint: {
        Args: { checkpoint: string; up: boolean }
        Returns: boolean
      }
      mute_conversation: {
        Args: { conversation: string; muted: boolean }
        Returns: boolean
      }
      my_badges: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          earned_at: string
          ends_on: string
          how: Json
          icon: string
          id: string
          name: Json
          points: number
          progress: number
          rule: string
          seen_at: string
          slug: string
          starts_on: string
          threshold: number
          tone: string
        }[]
      }
      my_blocked_riders: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          blocked_at: string
          display_name: string
          handle: string
          rider_id: string
        }[]
      }
      my_challenges: {
        Args: Record<PropertyKey, never>
        Returns: {
          bonus_points: number
          checkpoints: number
          creator_name: string
          ends_at: string
          id: string
          members: Json
          mine: boolean
          my_status: string
          quest_id: string
          quest_title: Json
          starts_at: string
          status: string
        }[]
      }
      my_conversations: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_write: boolean
          group_id: string
          id: string
          kind: string
          last_at: string
          last_body: string
          last_kind: string
          last_mine: boolean
          last_sender: string
          muted: boolean
          my_role: string
          photo_path: string
          rider_id: string
          title: string
          unread: number
        }[]
      }
      my_goals: {
        Args: Record<PropertyKey, never>
        Returns: {
          day_km: number
          paused: boolean
          paused_until: string
          week_days: number
          week_km: number
        }[]
      }
      my_group_resets: {
        Args: { group_id: string }
        Returns: {
          created_at: string
          id: string
          part: string
          reason: string
          review_answer: string
          review_asked_at: string
        }[]
      }
      my_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          closed_reason: string
          description: string
          id: string
          invited_by: string
          invited_by_name: string
          join_mode: string
          members: number
          my_role: string
          my_status: string
          name: string
          open_requests: number
          pending_from: string
          pending_join_mode: string
          photo_path: string
          region: string
          status: string
        }[]
      }
      my_kin: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          bike_model: string
          display_name: string
          kin_since: string
          rider_id: string
        }[]
      }
      my_kin_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          bike_model: string
          direction: string
          display_name: string
          expires_at: string
          handle: string
          rider_id: string
          sent_at: string
        }[]
      }
      my_message_removals: {
        Args: { conversation: string }
        Returns: {
          created_at: string
          id: string
          message_id: number
          reason: string
          review_answer: string
          review_asked_at: string
        }[]
      }
      my_notifications: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          created_at: string
          destination_name: string
          display_name: string
          group_id: string
          id: string
          kind: string
          note: string
          quest_id: string
          read_at: string
          ride_out_id: string
          rider_id: string
          sos_id: string
        }[]
      }
      my_official_challenges: {
        Args: Record<PropertyKey, never>
        Returns: {
          badge_icon: string
          badge_name: Json
          badge_tone: string
          completed_at: string
          ends_on: string
          goal: string
          goal_value: number
          host_name: string
          id: string
          joined: boolean
          points: number
          progress: number
          slug: string
          starts_on: string
          summary: Json
          theme_name: Json
          title: Json
        }[]
      }
      my_points: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance: number
          earned: number
          season: number
        }[]
      }
      my_points_history: {
        Args: { before?: number; page?: number }
        Returns: {
          amount: number
          badge_name: Json
          created_at: string
          id: number
          kind: string
          note: string
          quest_title: Json
        }[]
      }
      my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          age_confirmed_at: string | null
          avatar_path: string | null
          bikes_visibility: string
          created_at: string
          direct_messages: boolean
          display_name: string | null
          find_me_asked_at: string | null
          findable_by: string
          handle: string
          handle_changed_at: string | null
          hide_ride_ends: boolean
          id: string
          is_verified_rider: boolean
          language: string
          last_location: unknown
          last_location_at: string | null
          location_visibility: string
          phone_verified: boolean
          profile_visibility: string
          quest_progress_visibility: string
          rides_visibility: string
          units: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: true
        }
      }
      my_push_phones: { Args: Record<PropertyKey, never>; Returns: number }
      my_ride_days: {
        Args: { from_on: string; to_on: string }
        Returns: {
          distance_m: number
          rides: string[]
          rode_on: string
        }[]
      }
      my_ride_outs: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["CompositeTypes"]["ride_out_card"][]
        SetofOptions: {
          from: "*"
          to: "ride_out_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      my_ride_states: {
        Args: Record<PropertyKey, never>
        Returns: {
          asking: string[]
          cancelled: boolean
          declined: string[]
          departs_at: string
          destination_name: string
          joined: string[]
          my_status: string
          plan_changed_at: string
          ride_id: string
        }[]
      }
      my_rider_link: { Args: Record<PropertyKey, never>; Returns: string }
      my_riding: {
        Args: Record<PropertyKey, never>
        Returns: {
          destination_name: string
          ends_at: string
          ride_out_id: string
          started_at: string
        }[]
      }
      my_sos: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          created_at: string
          ended_at: string
          friends: number
          id: string
          phones: number
          status: string
          to_contacts: boolean
          urgent: boolean
        }[]
      }
      my_sos_riders: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          display_name: string
          my_pick: string
          opted_out: boolean
          picked_at: string
          rider_id: string
        }[]
      }
      my_staff_role: { Args: Record<PropertyKey, never>; Returns: string }
      my_suspension: {
        Args: Record<PropertyKey, never>
        Returns: {
          from_at: string
          reason: string
          review_answer: string
          review_asked_at: string
          until: string
        }[]
      }
      my_unread_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      nearby_ride_outs: {
        Args: { lat: number; lng: number; radius_km?: number }
        Returns: Database["public"]["CompositeTypes"]["ride_out_card"][]
        SetofOptions: {
          from: "*"
          to: "ride_out_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      open_checkin_photo: { Args: { checkin: string }; Returns: string }
      open_direct_chat: { Args: { rider: string }; Returns: string }
      open_kin_invite: {
        Args: { code: string }
        Returns: {
          bike_model: string
          display_name: string
          handle: string
          result: string
          rider_id: string
        }[]
      }
      open_reported_photo: { Args: { report: string }; Returns: string }
      opt_out_as_contact: { Args: { contact_token: string }; Returns: boolean }
      opt_out_of_sos: { Args: { rider: string }; Returns: string }
      peek_kin_invite: {
        Args: { code: string }
        Returns: {
          bike_model: string
          display_name: string
          result: string
          rider_id: string
        }[]
      }
      post_ride_out: {
        Args: {
          bike_id?: string
          departs_at: string
          destination_name: string
          group_id?: string
          kind?: string
          learners_welcome?: boolean
          max_riders?: number
          meeting_lat: number
          meeting_lng: number
          meeting_name: string
          note?: string
          pace?: string
          returns_at?: string
          start_town?: string
          visibility?: string
        }
        Returns: string
      }
      public_ride_out: {
        Args: { ride_id: string }
        Returns: {
          area_lat: number
          area_lng: number
          departs_at: string
          destination_name: string
          id: string
          kind: string
          leader_first_name: string
          learners_welcome: boolean
          max_riders: number
          note: string
          pace: string
          returns_at: string
          rider_count: number
          start_town: string
          start_town_near: boolean
        }[]
      }
      push_chat_job: {
        Args: { batch: string }
        Returns: {
          auth: string
          conversation_id: string
          endpoint: string
          kind: string
          language: string
          p256dh: string
          title: string
        }[]
      }
      push_job: {
        Args: { notification: string }
        Returns: {
          auth: string
          destination_name: string
          display_name: string
          endpoint: string
          group_id: string
          kind: string
          language: string
          p256dh: string
          quest_id: string
          ride_out_id: string
          rider_id: string
          sos_id: string
        }[]
      }
      push_reached: {
        Args: { notification: string; phones: number }
        Returns: undefined
      }
      push_result: {
        Args: { endpoint: string; gone: boolean }
        Returns: undefined
      }
      push_summary_job: {
        Args: { session: string }
        Returns: {
          auth: string
          endpoint: string
          held_messages: number
          held_other: number
          language: string
          p256dh: string
        }[]
      }
      record_for_everyone: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      record_open_in_app: { Args: Record<PropertyKey, never>; Returns: boolean }
      record_open_to_me: { Args: Record<PropertyKey, never>; Returns: boolean }
      remove_emergency_contact: { Args: { contact: string }; Returns: boolean }
      remove_from_group: {
        Args: { ban?: boolean; group_id: string; rider: string }
        Returns: string
      }
      remove_kin: { Args: { rider: string }; Returns: boolean }
      remove_push_subscription: {
        Args: { endpoint?: string }
        Returns: boolean
      }
      remove_rider: {
        Args: { ride_id: string; rider_id: string }
        Returns: boolean
      }
      remove_sos_friend: { Args: { friend: string }; Returns: boolean }
      report_challenge: {
        Args: { challenge: string; note?: string; reason: string }
        Returns: string
      }
      report_from_inbox: {
        Args: { note?: string; notification: string; reason: string }
        Returns: string
      }
      report_group: {
        Args: { grp: string; note?: string; part?: string; reason: string }
        Returns: string
      }
      report_message: {
        Args: { message: number; note?: string; reason: string }
        Returns: string
      }
      report_ride_out: {
        Args: { note?: string; reason: string; ride: string }
        Returns: string
      }
      report_rider: {
        Args: {
          found_with?: string
          note?: string
          reason: string
          rider: string
        }
        Returns: string
      }
      report_road: {
        Args: {
          accuracy: number
          kind: string
          lat: number
          lng: number
          subtype: string
        }
        Returns: string
      }
      request_help: {
        Args: {
          accuracy: number
          category: string
          lat: number
          lng: number
          plus_code?: string
          someone_hurt: boolean
          to_contacts?: boolean
        }
        Returns: string
      }
      request_to_join: {
        Args: { bike_id?: string; ride_id: string }
        Returns: string
      }
      reset_group_detail: {
        Args: { part: string; reason: string; report: string }
        Returns: string
      }
      reset_rider_link: { Args: Record<PropertyKey, never>; Returns: string }
      ride_out: {
        Args: { lat?: number; lng?: number; ride_id: string }
        Returns: Database["public"]["CompositeTypes"]["ride_out_card"]
        SetofOptions: {
          from: "*"
          to: "ride_out_card"
          isOneToOne: true
          isSetofReturn: true
        }
      }
      ride_out_members: {
        Args: { ride_id: string }
        Returns: {
          avatar_path: string
          bike_model: string
          decided_at: string
          display_name: string
          is_kin: boolean
          plan_confirmed_at: string
          requested_at: string
          rider_id: string
          status: string
        }[]
      }
      ride_track: { Args: { ride: string }; Returns: Json }
      rider_by_link: {
        Args: { link_token: string }
        Returns: Database["public"]["CompositeTypes"]["rider_card"][]
        SetofOptions: {
          from: "*"
          to: "rider_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      rider_profile: {
        Args: { found_with?: string; rider: string }
        Returns: Database["public"]["CompositeTypes"]["rider_card"][]
        SetofOptions: {
          from: "*"
          to: "rider_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      rider_ride: {
        Args: { ride: string }
        Returns: {
          bike: string
          distance_m: number
          rider_id: string
          rode_on: string
          track: Json
        }[]
      }
      rider_rides: {
        Args: { rider: string; skip?: number }
        Returns: {
          bike: string
          distance_m: number
          ride_id: string
          rode_on: string
        }[]
      }
      rider_storage_objects: {
        Args: { rider: string }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
      road_reports_now: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmed_at: string
          created_at: string
          id: string
          kind: string
          lat: number
          lng: number
          mine: boolean
          my_vote: boolean
          subtype: string
        }[]
      }
      route_from_quest: { Args: { quest: string }; Returns: string }
      route_line:
        | {
            Args: {
              quest: Omit<
                Database["public"]["Tables"]["quests"]["Row"],
                Database["public"]["Tables"]["quests"]["ComputedFields"]
              >
            }
            Returns: Json
          }
        | {
            Args: {
              route: Omit<
                Database["public"]["Tables"]["routes"]["Row"],
                Database["public"]["Tables"]["routes"]["ComputedFields"]
              >
            }
            Returns: Json
          }
      route_sketch: {
        Args: {
          route: Omit<
            Database["public"]["Tables"]["routes"]["Row"],
            Database["public"]["Tables"]["routes"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      save_app_push: {
        Args: { auth: string; language?: string; p256dh: string; token: string }
        Returns: undefined
      }
      save_push_subscription: {
        Args: {
          auth: string
          endpoint: string
          language?: string
          p256dh: string
        }
        Returns: undefined
      }
      save_quest_spots: {
        Args: { quest: string; spots: Json }
        Returns: number
      }
      search_riders: {
        Args: { query: string }
        Returns: Database["public"]["CompositeTypes"]["rider_card"][]
        SetofOptions: {
          from: "*"
          to: "rider_card"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      send_kin_request: {
        Args: { found_with?: string; rider: string }
        Returns: {
          ask_again_at: string
          result: string
        }[]
      }
      send_message: {
        Args: { body: string; conversation: string }
        Returns: number
      }
      send_photo: {
        Args: { height: number; slot: string; width: number }
        Returns: number
      }
      send_pin: {
        Args: {
          accuracy: number
          conversation: string
          lat: number
          lng: number
        }
        Returns: number
      }
      set_chat_extras: {
        Args: { is_on: boolean; place: string }
        Returns: boolean
      }
      set_group_photo: {
        Args: { group_id: string; path: string }
        Returns: string
      }
      set_group_role: {
        Args: { group_id: string; rider: string; role: string }
        Returns: string
      }
      set_groups_for_everyone: { Args: { is_on: boolean }; Returns: boolean }
      set_handle: { Args: { handle: string }; Returns: string }
      set_join_mode: {
        Args: { group_id: string; join_mode: string }
        Returns: {
          applies_at: string
          result: string
        }[]
      }
      set_main_bike: { Args: { bike: string }; Returns: boolean }
      set_my_goals: {
        Args: {
          day_km: number
          paused: boolean
          paused_until?: string
          week_days: number
          week_km: number
        }
        Returns: undefined
      }
      set_record_for_everyone: { Args: { is_on: boolean }; Returns: boolean }
      sos_answers: {
        Args: { sos: string }
        Returns: {
          answer: string
          answered_at: string
          display_name: string
          eta_min: number
          rider_id: string
        }[]
      }
      start_checkin: {
        Args: { accuracy: number; checkpoint: string; lat: number; lng: number }
        Returns: {
          checkin: string
          distance_m: number
          photo_due_by: string
          result: string
        }[]
      }
      start_photo: { Args: { conversation: string }; Returns: string }
      start_quest: { Args: { quest: string }; Returns: string }
      start_ride: {
        Args: { bike: string; ride: string; started_at: string }
        Returns: undefined
      }
      start_riding: { Args: Record<PropertyKey, never>; Returns: undefined }
      still_recording: { Args: { ride: string }; Returns: boolean }
      take_back_opt_out: { Args: { contact_token: string }; Returns: boolean }
      top_bikers: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          display_name: string
          me: boolean
          place: number
          quests: number
          rider_id: string
        }[]
      }
      top_quests: {
        Args: Record<PropertyKey, never>
        Returns: {
          completions: number
          kind: string
          place: number
          quest_id: string
          title: Json
        }[]
      }
      top_routes: {
        Args: Record<PropertyKey, never>
        Returns: {
          place: number
          route_id: string
          saves: number
          title: Json
        }[]
      }
      unblock_rider: { Args: { rider: string }; Returns: boolean }
      undo_sos_opt_out: { Args: { rider: string }; Returns: string }
      update_ride_out: {
        Args: {
          bike_id: string
          departs_at: string
          destination_name: string
          kind: string
          learners_welcome: boolean
          max_riders: number
          note: string
          pace: string
          returns_at: string
          ride_id: string
          visibility: string
        }
        Returns: undefined
      }
      vote_road_report: {
        Args: { report: string; still_there: boolean }
        Returns: string
      }
      withdraw_kin_request: { Args: { rider: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      ride_out_card: {
        id: string | null
        leader_id: string | null
        leader_name: string | null
        leader_avatar_path: string | null
        leader_bike_model: string | null
        leader_is_kin: boolean | null
        destination_name: string | null
        departs_at: string | null
        pace: string | null
        max_riders: number | null
        rider_count: number | null
        learners_welcome: boolean | null
        note: string | null
        visibility: string | null
        status: string | null
        cancelled_at: string | null
        plan_changed_at: string | null
        area_lat: number | null
        area_lng: number | null
        distance_km: number | null
        my_role: string | null
        my_plan_confirmed_at: string | null
        meeting_name: string | null
        meeting_lat: number | null
        meeting_lng: number | null
        kind: string | null
        returns_at: string | null
        start_town: string | null
        start_town_near: boolean | null
      }
      rider_card: {
        rider_id: string | null
        handle: string | null
        display_name: string | null
        avatar_path: string | null
        bike_model: string | null
        relationship: string | null
        can_request: boolean | null
      }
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
