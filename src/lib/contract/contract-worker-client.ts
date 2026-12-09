import { releaseProxy, wrap } from 'comlink'
import type { JsonSchema } from '@shared/document'
import type { ContractWorkerApi } from '@/lib/contract/quicktype'

export type ContractWorkerRequestOptions = {
  signal?: AbortSignal
}

/** One live worker. `close` must stop any work it is still doing. */
export type ContractWorkerConnection = {
  api: {
    infer: (samples: Array<string>) => Promise<JsonSchema>
    generateTypeScript: (jsonSchema: JsonSchema) => Promise<string>
  }
  close: () => void
}

function abortError(message = 'Worker request was aborted') {
  const error = new Error(message)
  error.name = 'AbortError'
  return error
}

function connectBrowserWorker(): ContractWorkerConnection {
  const worker = new Worker(
    new URL('../../workers/contract.worker.ts', import.meta.url),
    { type: 'module' },
  )
  const api = wrap<ContractWorkerApi>(worker)
  return {
    api,
    close() {
      api[releaseProxy]()
      worker.terminate()
    },
  }
}

type PendingRequest = {
  connection: ContractWorkerConnection
  /** Rejects the request and detaches its abort listener. */
  fail: (error: Error) => void
}

/**
 * Runs inference and code generation in a browser worker.
 *
 * A worker handles messages one at a time and quicktype cannot be interrupted,
 * so aborting a request closes the worker and starts a fresh one on the next
 * request. That stops stale work from queueing ahead of the next request. Any
 * other request still running on the closed worker is rejected with an
 * `AbortError`; callers that abort one request while keeping another must
 * retry it.
 */
export class ContractWorkerClient {
  private connection?: ContractWorkerConnection
  private readonly pending = new Set<PendingRequest>()

  private constructor(
    private readonly connect: () => ContractWorkerConnection,
  ) {}

  static create(
    connect: () => ContractWorkerConnection = connectBrowserWorker,
  ) {
    return new ContractWorkerClient(connect)
  }

  infer(samples: Array<string>, options?: ContractWorkerRequestOptions) {
    return this.request((api) => api.infer(samples), options?.signal)
  }

  generateTypeScript(
    jsonSchema: JsonSchema,
    options?: ContractWorkerRequestOptions,
  ) {
    return this.request(
      (api) => api.generateTypeScript(jsonSchema),
      options?.signal,
    )
  }

  terminate() {
    if (this.connection) this.discard(this.connection, 'Worker was terminated')
  }

  private request<T>(
    call: (api: ContractWorkerConnection['api']) => Promise<T>,
    signal?: AbortSignal,
  ) {
    if (signal?.aborted) return Promise.reject(abortError())

    const connection = (this.connection ??= this.connect())
    return new Promise<T>((resolve, reject) => {
      const handleAbort = () => this.discard(connection)
      const detach = () => {
        this.pending.delete(entry)
        signal?.removeEventListener('abort', handleAbort)
      }
      const entry: PendingRequest = {
        connection,
        fail: (error) => {
          detach()
          reject(error)
        },
      }

      this.pending.add(entry)
      signal?.addEventListener('abort', handleAbort, { once: true })
      call(connection.api).then(
        (value) => {
          detach()
          resolve(value)
        },
        (error: unknown) => {
          detach()
          reject(error)
        },
      )
    })
  }

  private discard(connection: ContractWorkerConnection, reason?: string) {
    if (this.connection === connection) this.connection = undefined
    connection.close()
    for (const entry of [...this.pending]) {
      if (entry.connection === connection) entry.fail(abortError(reason))
    }
  }
}
