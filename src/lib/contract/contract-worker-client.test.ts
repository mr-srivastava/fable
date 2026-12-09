import { describe, expect, it, vi } from 'vitest'
import { ContractWorkerClient } from './contract-worker-client'
import type { ContractWorkerConnection } from './contract-worker-client'
import type { JsonSchema } from '@shared/document'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function fakeWorkers() {
  const connections: Array<{
    connection: ContractWorkerConnection
    infers: Array<Deferred<JsonSchema>>
    close: ReturnType<typeof vi.fn>
  }> = []
  const connect = () => {
    const infers: Array<Deferred<JsonSchema>> = []
    const close = vi.fn()
    const connection: ContractWorkerConnection = {
      api: {
        infer: () => {
          const next = deferred<JsonSchema>()
          infers.push(next)
          return next.promise
        },
        generateTypeScript: () => Promise.resolve('type X = {}'),
      },
      close,
    }
    connections.push({ connection, infers, close })
    return connection
  }
  return { connections, connect }
}

describe('ContractWorkerClient', () => {
  it('resolves requests from the worker', async () => {
    const workers = fakeWorkers()
    const client = ContractWorkerClient.create(workers.connect)

    const result = client.infer(['{}'])
    workers.connections[0].infers[0].resolve({ type: 'object' })

    await expect(result).resolves.toEqual({ type: 'object' })
    expect(workers.connections[0].close).not.toHaveBeenCalled()
  })

  it('closes the worker on abort so stale work cannot queue', async () => {
    const workers = fakeWorkers()
    const client = ContractWorkerClient.create(workers.connect)
    const controller = new AbortController()

    const stale = client.infer(['{}'], { signal: controller.signal })
    controller.abort()

    await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
    expect(workers.connections[0].close).toHaveBeenCalledTimes(1)

    const next = client.infer(['{"a":1}'])
    expect(workers.connections).toHaveLength(2)
    workers.connections[1].infers[0].resolve({ type: 'object' })
    await expect(next).resolves.toEqual({ type: 'object' })
  })

  it('rejects without starting work when the signal is already aborted', async () => {
    const workers = fakeWorkers()
    const client = ContractWorkerClient.create(workers.connect)
    const controller = new AbortController()
    controller.abort()

    await expect(
      client.infer(['{}'], { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(workers.connections).toHaveLength(0)
  })

  it('rejects in-flight requests when terminated', async () => {
    const workers = fakeWorkers()
    const client = ContractWorkerClient.create(workers.connect)

    const inFlight = client.infer(['{}'])
    client.terminate()

    await expect(inFlight).rejects.toMatchObject({ name: 'AbortError' })
    expect(workers.connections[0].close).toHaveBeenCalledTimes(1)
  })
})
