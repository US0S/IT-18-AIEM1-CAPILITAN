import { Test, TestingModule } from '@nestjs/testing';
import { ContributionduesService } from './contributiondues.service';

describe('ContributionduesService', () => {
  let service: ContributionduesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ContributionduesService],
    }).compile();

    service = module.get<ContributionduesService>(ContributionduesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
