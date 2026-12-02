export interface InviteDoc {
  groupId: string;
  createdBy: string;
  createdAt: Date;
  /** Copia pública para la vista previa del enlace */
  groupName?: string;
  groupDescription?: string;
}
