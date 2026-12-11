import { createClient } from "@connectrpc/connect";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { FileService } from "@app/api/base/file/v1/file_pb.ts";
import { createAuthorizedTransport } from "./transport";

export interface StoredFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  ownerId: string;
  createdAt?: Date;
}

export interface FileApi {
  listFiles(): Promise<readonly StoredFile[]>;
  uploadFile(
    name: string,
    contentType: string,
    data: Uint8Array,
    idempotencyKey: string,
  ): Promise<StoredFile>;
  deleteFile(id: string): Promise<void>;
}

export class RemoteFileApi implements FileApi {
  private readonly client;

  constructor(baseUrl: string, getToken: () => string | undefined) {
    const transport = createAuthorizedTransport(baseUrl, getToken);
    this.client = createClient(FileService, transport);
  }

  async listFiles(): Promise<readonly StoredFile[]> {
    const response = await this.client.listFiles({ pageSize: 50 });
    return response.files.map(mapFile);
  }

  async uploadFile(
    name: string,
    contentType: string,
    data: Uint8Array,
    idempotencyKey: string,
  ): Promise<StoredFile> {
    const response = await this.client.uploadFile({
      name,
      contentType,
      data,
      idempotencyKey,
    });
    if (!response.file) {
      throw new Error("Server returned an incomplete file record.");
    }
    return mapFile(response.file);
  }

  async deleteFile(id: string): Promise<void> {
    await this.client.deleteFile({ id });
  }
}

function mapFile(
  file: import("@app/api/base/file/v1/file_pb.ts").File,
): StoredFile {
  return {
    id: file.id,
    name: file.name,
    contentType: file.contentType,
    sizeBytes: Number(file.sizeBytes),
    ownerId: file.ownerId,
    ...(file.createdAt ? { createdAt: timestampDate(file.createdAt) } : {}),
  };
}
