export interface Tag {
  id: number;
  userId: number;
  name: string;
  color: string | null;
}

export interface TagCreateRequest {
  userId: number;
  name: string;
  color?: string | null;
}

export interface TagUpdateRequest {
  id: number;
  name: string;
  color?: string | null;
}
