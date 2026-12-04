import { Injectable } from '@nestjs/common';
import { IrisGateway } from '../gateway/iris.gateway';
import { PrismaService } from '../prisma/prisma.service';
import type { TopicSubscriptionDto } from './dto/topic-subscription.dto';

@Injectable()
export class TopicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly irisGateway: IrisGateway,
  ) {}

  async subscribe(deviceId: string, dto: TopicSubscriptionDto) {
    const topicNames = [...new Set(dto.topics.map((topic) => topic.trim()))];

    await this.prisma.$transaction(async (tx) => {
      await tx.topic.createMany({
        data: topicNames.map((name) => ({ name })),
        skipDuplicates: true,
      });

      const topics = await tx.topic.findMany({
        where: { name: { in: topicNames } },
        select: { id: true },
      });

      await tx.deviceTopic.createMany({
        data: topics.map((topic) => ({
          deviceId,
          topicId: topic.id,
        })),
        skipDuplicates: true,
      });
    });

    this.irisGateway.joinDeviceToTopics(deviceId, topicNames);

    return {
      deviceId,
      subscribed: topicNames,
    };
  }

  async unsubscribe(deviceId: string, dto: TopicSubscriptionDto) {
    const topicNames = [...new Set(dto.topics.map((topic) => topic.trim()))];

    const topics = await this.prisma.topic.findMany({
      where: { name: { in: topicNames } },
      select: { id: true },
    });

    if (topics.length > 0) {
      await this.prisma.deviceTopic.deleteMany({
        where: {
          deviceId,
          topicId: { in: topics.map((topic) => topic.id) },
        },
      });
    }

    this.irisGateway.leaveDeviceFromTopics(deviceId, topicNames);

    return {
      deviceId,
      unsubscribed: topicNames,
    };
  }

  async findAll() {
    const topics = await this.prisma.topic.findMany({
      include: {
        _count: {
          select: { devices: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    const data = topics.map((topic) => ({
      id: topic.id,
      name: topic.name,
      subscriberCount: topic._count.devices,
      createdAt: topic.createdAt,
    }));

    return {
      data,
      total: data.length,
    };
  }
}
