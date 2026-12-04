import type { IrisGateway } from '../gateway/iris.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import { TopicsService } from './topics.service';

describe('TopicsService', () => {
  let service: TopicsService;
  let prisma: {
    topic: {
      createMany: jest.Mock;
      findMany: jest.Mock;
    };
    deviceTopic: {
      createMany: jest.Mock;
      deleteMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let irisGateway: {
    joinDeviceToTopics: jest.Mock;
    leaveDeviceFromTopics: jest.Mock;
  };

  beforeEach(() => {
    const topicRows = [
      { id: 't-1', name: 'news' },
      { id: 't-2', name: 'alerts' },
    ];
    prisma = {
      topic: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        findMany: jest.fn().mockResolvedValue(topicRows),
      },
      deviceTopic: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb(prisma),
      ),
    };
    irisGateway = {
      joinDeviceToTopics: jest.fn(),
      leaveDeviceFromTopics: jest.fn(),
    };

    service = new TopicsService(
      prisma as unknown as PrismaService,
      irisGateway as unknown as IrisGateway,
    );
  });

  it('subscribes device to deduplicated topics and joins socket rooms', async () => {
    const result = await service.subscribe('dev-1', {
      topics: ['news', 'alerts', 'news'],
    });

    expect(prisma.topic.createMany).toHaveBeenCalledWith({
      data: [{ name: 'news' }, { name: 'alerts' }],
      skipDuplicates: true,
    });
    expect(prisma.deviceTopic.createMany).toHaveBeenCalledWith({
      data: [
        { deviceId: 'dev-1', topicId: 't-1' },
        { deviceId: 'dev-1', topicId: 't-2' },
      ],
      skipDuplicates: true,
    });
    expect(irisGateway.joinDeviceToTopics).toHaveBeenCalledWith('dev-1', [
      'news',
      'alerts',
    ]);
    expect(result).toEqual({
      deviceId: 'dev-1',
      subscribed: ['news', 'alerts'],
    });
  });

  it('unsubscribes device from topics and leaves socket rooms', async () => {
    const result = await service.unsubscribe('dev-1', {
      topics: ['news'],
    });

    expect(prisma.deviceTopic.deleteMany).toHaveBeenCalledWith({
      where: { deviceId: 'dev-1', topicId: { in: ['t-1', 't-2'] } },
    });
    expect(irisGateway.leaveDeviceFromTopics).toHaveBeenCalledWith('dev-1', [
      'news',
    ]);
    expect(result).toEqual({
      deviceId: 'dev-1',
      unsubscribed: ['news'],
    });
  });
});
