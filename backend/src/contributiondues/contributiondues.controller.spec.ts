import { Test, TestingModule } from '@nestjs/testing';
import { ContributionduesController } from './contributiondues.controller';
import { ContributionduesService } from './contributiondues.service';

describe('ContributionduesController', () => {
  let controller: ContributionduesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ContributionduesController],
      providers: [ContributionduesService],
    }).compile();

    controller = module.get<ContributionduesController>(ContributionduesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
