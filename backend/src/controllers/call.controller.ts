import type { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { callService } from '../services';
import { UnauthorizedError } from '../errors';
import { qInt, qStr, type AuthRequest } from '../types/http';

class CallController {
  async initiate(req: AuthRequest, res: Response) {
    const call = await callService.initiate(req.user.id, req.body);
    res.status(StatusCodes.CREATED).json({ status: 'success', data: call });
  }

  async getIceServers(req: AuthRequest, res: Response) {
    res.json({ status: 'success', data: callService.getIceServers(req.user.id) });
  }

  async join(req: AuthRequest, res: Response) {
    res.json({ status: 'success', data: await callService.join(req.params.callId, req.user) });
  }

  async startRecording(req: AuthRequest, res: Response) {
    res.status(201).json({ status: 'success', data: await callService.startRecording(req.params.callId, req.user) });
  }

  async stopRecording(req: AuthRequest, res: Response) {
    res.json({ status: 'success', data: await callService.stopRecording(req.params.callId, req.user) });
  }

  /** Webhook de LiveKit: sin sesión, lo autentica la firma (header Authorization). */
  async sfuWebhook(req: Request, res: Response) {
    const body = typeof req.body === 'string' ? req.body : '';
    try {
      await callService.handleSfuWebhook(body, req.get('authorization'));
    } catch (err) {
      throw new UnauthorizedError((err as Error).message || 'Invalid webhook');
    }
    res.json({ status: 'success' });
  }

  async recordQuality(req: AuthRequest, res: Response) {
    await callService.recordQuality(req.params.callId, req.user.id, req.body);
    res.json({ status: 'success', message: 'Recorded' });
  }

  async getById(req: AuthRequest, res: Response) {
    const call = await callService.getById(req.params.callId, req.user.id);
    res.json({ status: 'success', data: call });
  }

  async updateStatus(req: AuthRequest, res: Response) {
    const call = await callService.updateStatus(
      req.params.callId, req.user.id, req.body.status, req.body.end_reason
    );
    res.json({ status: 'success', data: call });
  }

  async updateParticipant(req: AuthRequest, res: Response) {
    const participant = await callService.updateParticipant(
      req.params.callId, req.user.id, req.params.userId, req.body
    );
    res.json({ status: 'success', data: participant });
  }

  async getByConversation(req: AuthRequest, res: Response) {
    const { limit, offset } = req.query;
    const calls = await callService.getByConversation(
      req.params.conversationId,
      req.user.id,
      { limit: qInt(limit, 20), offset: qInt(offset, 0) }
    );
    res.json({ status: 'success', data: calls });
  }

  async getActive(req: AuthRequest, res: Response) {
    const calls = await callService.getActiveByUser(req.user.id);
    res.json({ status: 'success', data: calls });
  }

  async getHistory(req: AuthRequest, res: Response) {
    const { limit, offset, filter } = req.query;
    const calls = await callService.getHistoryByUser(
      req.user.id,
      { limit: qInt(limit, 50), offset: qInt(offset, 0) },
      qStr(filter),
    );
    res.json({ status: 'success', data: calls });
  }
}

export default new CallController();
