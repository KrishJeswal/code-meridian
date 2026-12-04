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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      analyses: {
        Row: {
          adapter: string | null
          branch: string | null
          classify_note: string | null
          commit_sha: string | null
          created_at: string
          created_by: string
          error: string | null
          files_parsed: number | null
          files_skipped: number | null
          files_total: number | null
          finished_at: string | null
          id: string
          imports_total: number | null
          org_id: string
          project_id: string
          stage: Database["public"]["Enums"]["analysis_stage"] | null
          stage_at: string | null
          stage_message: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["analysis_status"]
        }
        ComputedFields: never
        Insert: {
          adapter?: string | null
          branch?: string | null
          classify_note?: string | null
          commit_sha?: string | null
          created_at?: string
          created_by: string
          error?: string | null
          files_parsed?: number | null
          files_skipped?: number | null
          files_total?: number | null
          finished_at?: string | null
          id?: string
          imports_total?: number | null
          org_id: string
          project_id: string
          stage?: Database["public"]["Enums"]["analysis_stage"] | null
          stage_at?: string | null
          stage_message?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["analysis_status"]
        }
        Update: {
          adapter?: string | null
          branch?: string | null
          classify_note?: string | null
          commit_sha?: string | null
          created_at?: string
          created_by?: string
          error?: string | null
          files_parsed?: number | null
          files_skipped?: number | null
          files_total?: number | null
          finished_at?: string | null
          id?: string
          imports_total?: number | null
          org_id?: string
          project_id?: string
          stage?: Database["public"]["Enums"]["analysis_stage"] | null
          stage_at?: string | null
          stage_message?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["analysis_status"]
        }
        Relationships: [
          {
            foreignKeyName: "analyses_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analyses_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      edges: {
        Row: {
          analysis_id: string
          detail: string | null
          id: number
          kind: Database["public"]["Enums"]["edge_kind"]
          line: number | null
          org_id: string
          source_file_id: string
          specifier: string | null
          target_file_id: string | null
          type_only: boolean
          unresolved_reason: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          detail?: string | null
          id?: never
          kind: Database["public"]["Enums"]["edge_kind"]
          line?: number | null
          org_id: string
          source_file_id: string
          specifier?: string | null
          target_file_id?: string | null
          type_only?: boolean
          unresolved_reason?: string | null
        }
        Update: {
          analysis_id?: string
          detail?: string | null
          id?: never
          kind?: Database["public"]["Enums"]["edge_kind"]
          line?: number | null
          org_id?: string
          source_file_id?: string
          specifier?: string | null
          target_file_id?: string | null
          type_only?: boolean
          unresolved_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "edges_analysis_id_org_id_fkey"
            columns: ["analysis_id", "org_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "edges_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edges_source_file_id_analysis_id_fkey"
            columns: ["source_file_id", "analysis_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "analysis_id"]
          },
          {
            foreignKeyName: "edges_target_file_id_analysis_id_fkey"
            columns: ["target_file_id", "analysis_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "analysis_id"]
          },
        ]
      }
      explanations: {
        Row: {
          body: string
          created_at: string
          id: number
          input_hash: string
          model: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: never
          input_hash: string
          model: string
          org_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          input_hash?: string
          model?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "explanations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      file_roles: {
        Row: {
          analysis_id: string
          file_id: string
          id: number
          model: string | null
          org_id: string
          role: string
          source: Database["public"]["Enums"]["file_role_source"]
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          file_id: string
          id?: never
          model?: string | null
          org_id: string
          role: string
          source: Database["public"]["Enums"]["file_role_source"]
        }
        Update: {
          analysis_id?: string
          file_id?: string
          id?: never
          model?: string | null
          org_id?: string
          role?: string
          source?: Database["public"]["Enums"]["file_role_source"]
        }
        Relationships: [
          {
            foreignKeyName: "file_roles_analysis_id_org_id_fkey"
            columns: ["analysis_id", "org_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "file_roles_file_id_analysis_id_fkey"
            columns: ["file_id", "analysis_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "analysis_id"]
          },
          {
            foreignKeyName: "file_roles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          analysis_id: string
          exports: string[] | null
          exports_incomplete: string | null
          id: string
          lines: number | null
          module: string
          org_id: string
          parsed: boolean
          path: string
          reached_by_framework: boolean
          sha256: string | null
          size_bytes: number | null
          skip_detail: string | null
          skip_reason: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          exports?: string[] | null
          exports_incomplete?: string | null
          id?: string
          lines?: number | null
          module: string
          org_id: string
          parsed: boolean
          path: string
          reached_by_framework?: boolean
          sha256?: string | null
          size_bytes?: number | null
          skip_detail?: string | null
          skip_reason?: string | null
        }
        Update: {
          analysis_id?: string
          exports?: string[] | null
          exports_incomplete?: string | null
          id?: string
          lines?: number | null
          module?: string
          org_id?: string
          parsed?: boolean
          path?: string
          reached_by_framework?: boolean
          sha256?: string | null
          size_bytes?: number | null
          skip_detail?: string | null
          skip_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "files_analysis_id_org_id_fkey"
            columns: ["analysis_id", "org_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "files_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      insights: {
        Row: {
          analysis_id: string
          blast_radius: number
          fan_in: number
          fan_out: number
          file_id: string
          id: number
          org_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          blast_radius: number
          fan_in: number
          fan_out: number
          file_id: string
          id?: never
          org_id: string
        }
        Update: {
          analysis_id?: string
          blast_radius?: number
          fan_in?: number
          fan_out?: number
          file_id?: string
          id?: never
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "insights_analysis_id_org_id_fkey"
            columns: ["analysis_id", "org_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "insights_file_id_analysis_id_fkey"
            columns: ["file_id", "analysis_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "analysis_id"]
          },
          {
            foreignKeyName: "insights_org_id_fkey"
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
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
        }
        Update: {
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          created_at: string
          id: string
          org_id: string
          repo_name: string
          repo_owner: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          repo_name: string
          repo_owner: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          repo_name?: string
          repo_owner?: string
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
      route_gaps: {
        Row: {
          analysis_id: string
          detail: string
          file_id: string
          id: number
          line: number
          org_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          detail: string
          file_id: string
          id?: never
          line: number
          org_id: string
          reason: string
        }
        Update: {
          analysis_id?: string
          detail?: string
          file_id?: string
          id?: never
          line?: number
          org_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_gaps_analysis_id_org_id_fkey"
            columns: ["analysis_id", "org_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "route_gaps_file_id_analysis_id_fkey"
            columns: ["file_id", "analysis_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "analysis_id"]
          },
          {
            foreignKeyName: "route_gaps_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          analysis_id: string
          file_id: string
          id: number
          line: number
          method: string
          org_id: string
          path: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          file_id: string
          id?: never
          line: number
          method: string
          org_id: string
          path: string
        }
        Update: {
          analysis_id?: string
          file_id?: string
          id?: never
          line?: number
          method?: string
          org_id?: string
          path?: string
        }
        Relationships: [
          {
            foreignKeyName: "routes_analysis_id_org_id_fkey"
            columns: ["analysis_id", "org_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "routes_file_id_analysis_id_fkey"
            columns: ["file_id", "analysis_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "analysis_id"]
          },
          {
            foreignKeyName: "routes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      analysis_stage:
        | "fetching"
        | "selecting"
        | "parsing"
        | "storing"
        | "classifying"
      analysis_status: "queued" | "running" | "complete" | "failed"
      edge_kind: "import" | "reexport" | "dynamic" | "require"
      file_role_source: "convention" | "model"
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
  public: {
    Enums: {
      analysis_stage: [
        "fetching",
        "selecting",
        "parsing",
        "storing",
        "classifying",
      ],
      analysis_status: ["queued", "running", "complete", "failed"],
      edge_kind: ["import", "reexport", "dynamic", "require"],
      file_role_source: ["convention", "model"],
    },
  },
} as const
