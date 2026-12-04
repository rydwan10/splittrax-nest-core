import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { API_PREFIX, configureApp } from '../../src/app.setup.js';
import { MOCK_USER_HEADER } from '../../src/common/current-user.decorator.js';
import { MockStore } from '../../src/mock/mock-store.js';

export interface TestApp {
  app: INestApplication;
  store: MockStore;
  /** Requests as a given mock user (defaults to the seeded "me"). */
  http(userId?: string): HttpClient;
  close(): Promise<void>;
}

export interface HttpClient {
  get(path: string): request.Test;
  post(path: string): request.Test;
  put(path: string): request.Test;
  delete(path: string): request.Test;
}

/** Boots the real app with the same pipes, filter and interceptor as main.ts. */
export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  const server = app.getHttpServer();
  const url = (path: string) => `/${API_PREFIX}${path}`;

  return {
    app,
    store: app.get(MockStore),
    http: (userId?: string) => {
      const withUser = (t: request.Test) =>
        userId ? t.set(MOCK_USER_HEADER, userId) : t;
      return {
        get: (p) => withUser(request(server).get(url(p))),
        post: (p) => withUser(request(server).post(url(p))),
        put: (p) => withUser(request(server).put(url(p))),
        delete: (p) => withUser(request(server).delete(url(p))),
      };
    },
    close: () => app.close(),
  };
}
