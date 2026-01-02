'use client';

import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Camera,
  QrCode,
  ScanFace,
  RefreshCcw,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { verifyBeneficiaryFace } from '@/ai/flows/verify-beneficiary-face';

type VerificationStatus = 'idle' | 'loading' | 'success' | 'error';

export default function ScanPage() {
  const router = useRouter();
  const { toast } = useToast();
  const firestore = useFirestore();
  const { profile } = useUser();

  const [hasCameraPermission, setHasCameraPermission] = useState<
    boolean | undefined
  >(undefined);
  const [isClient, setIsClient] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [beneficiaryId, setBeneficiaryId] = useState('');
  const [verificationStatus, setVerificationStatus] =
    useState<VerificationStatus>('idle');
  const [verificationMessage, setVerificationMessage] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    const getCameraPermission = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setHasCameraPermission(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        setHasCameraPermission(true);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error('Error accessing camera:', error);
        setHasCameraPermission(false);
        toast({
          variant: 'destructive',
          title: 'Camera Access Denied',
          description:
            'Please enable camera permissions in your browser settings to use this app.',
        });
      }
    };

    if (isClient) {
      getCameraPermission();
    }
  }, [isClient, toast]);

  const handleCapturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0, video.videoWidth, video.videoHeight);
        const dataUri = canvas.toDataURL('image/jpeg');
        setCapturedPhoto(dataUri);
        setVerificationStatus('idle');
      }
    }
  };

  const handleRetakePhoto = () => {
    setCapturedPhoto(null);
    setVerificationStatus('idle');
  };

  const handleVerify = async () => {
    if (!capturedPhoto || !beneficiaryId || !firestore) {
      toast({
        variant: 'destructive',
        title: 'Missing Information',
        description: 'Please capture a photo and enter a Beneficiary ID.',
      });
      return;
    }

    setVerificationStatus('loading');
    setVerificationMessage('Starting verification...');

    try {
      // 1. Find the beneficiary by their JanSetu ID across all NGOs for simplicity
      // In a real app, you might scope this to the vendor's associated NGOs
      setVerificationMessage('Searching for beneficiary...');
      
      let beneficiaryData: any = null;

      // Note: This queries all NGO collections. This is not optimal for large scale.
      // A better approach would be a root-level `beneficiaries` collection with `ngoId`
      // or having the vendor know which NGO to query.
      // For this prototype, we query all known NGOs. This is a simplification.
      const ngosQuery = query(collection(firestore, 'ngos'));
      const ngoDocs = await getDocs(ngosQuery);
      
      for (const ngoDoc of ngoDocs.docs) {
          const beneficiariesRef = collection(firestore, 'ngos', ngoDoc.id, 'beneficiaries');
          const q = query(beneficiariesRef, where('janSetuId', '==', beneficiaryId.trim()));
          const querySnapshot = await getDocs(q);

          if (!querySnapshot.empty) {
              beneficiaryData = querySnapshot.docs[0].data();
              break; 
          }
      }

      if (!beneficiaryData) {
        throw new Error('Beneficiary not found or not active.');
      }
      
      if (beneficiaryData.status !== 'Approved') {
        throw new Error(`Beneficiary status is "${beneficiaryData.status}". Cannot verify.`);
      }

      setVerificationMessage('Beneficiary found. Verifying face...');

      // 2. Call the AI flow
      const result = await verifyBeneficiaryFace({
        livePhotoDataUri: capturedPhoto,
        registeredPhotoUrl: beneficiaryData.photoUrl,
      });

      if (result.isMatch) {
        setVerificationStatus('success');
        setVerificationMessage(result.reason);
        toast({
          title: 'Verification Successful!',
          description: 'Redirecting to beneficiary page...',
        });
        router.push(`/beneficiary/${beneficiaryId}`);
      } else {
        throw new Error(result.reason || 'Face does not match the registered user.');
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'An unknown error occurred.';
      setVerificationStatus('error');
      setVerificationMessage(errorMessage);
      toast({
        variant: 'destructive',
        title: 'Verification Failed',
        description: 'Beneficiary not found',
      });
    }
  };
  
  const getVerificationComponent = () => {
    switch (verificationStatus) {
      case 'loading':
        return (
          <Alert>
            <Loader2 className="h-4 w-4 animate-spin" />
            <AlertTitle>Verifying...</AlertTitle>
            <AlertDescription>{verificationMessage}</AlertDescription>
          </Alert>
        );
      case 'success':
        return (
          <Alert variant="default" className="border-green-500 text-green-700">
            <ShieldCheck className="h-4 w-4 text-green-500" />
            <AlertTitle>Verification Successful</AlertTitle>
            <AlertDescription>{verificationMessage}</AlertDescription>
          </Alert>
        );
      case 'error':
        return (
          <Alert variant="destructive">
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle>Verification Failed</AlertTitle>
            <AlertDescription>Beneficiary not found.</AlertDescription>
          </Alert>
        );
      case 'idle':
      default:
        return null;
    }
  };


  return (
    <div className="space-y-8 max-w-2xl mx-auto">
      <PageHeader
        title="Verify Beneficiary"
        description="Capture a photo and enter the Beneficiary ID to verify identity."
      />
      <canvas ref={canvasRef} className="hidden"></canvas>
      <Card>
        <CardHeader>
          <CardTitle>Scanner</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="aspect-video w-full bg-muted rounded-lg overflow-hidden relative">
            {capturedPhoto ? (
              <Image
                src={capturedPhoto}
                alt="Captured for verification"
                fill
                objectFit="cover"
              />
            ) : (
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                autoPlay
                muted
                playsInline
              />
            )}

            {hasCameraPermission && !capturedPhoto && (
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={handleCapturePhoto}
                >
                  <Camera className="mr-2 h-4 w-4" /> Capture Photo
                </Button>
              </div>
            )}
            {capturedPhoto && (
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={handleRetakePhoto}
                >
                  <RefreshCcw className="mr-2 h-4 w-4" /> Retake Photo
                </Button>
              </div>
            )}
          </div>
          {isClient && hasCameraPermission === false && (
            <Alert variant="destructive">
              <AlertTitle>Camera Access Required</AlertTitle>
              <AlertDescription>
                Please allow camera access to use this feature. Refresh the page
                after granting permission.
              </AlertDescription>
            </Alert>
          )}

          <Input
            placeholder="Enter Beneficiary ID (e.g., JS-8435A)"
            value={beneficiaryId}
            onChange={(e) => setBeneficiaryId(e.target.value)}
            disabled={verificationStatus === 'loading'}
          />

          <div className="pt-2">
            <Button
              variant="default"
              size="lg"
              className="w-full"
              onClick={handleVerify}
              disabled={!capturedPhoto || !beneficiaryId || verificationStatus === 'loading'}
            >
              {verificationStatus === 'loading' ? (
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              ) : (
                <ScanFace className="mr-2 h-5 w-5" />
              )}
              Verify with Face
            </Button>
          </div>
          <div className="pt-2">{getVerificationComponent()}</div>
        </CardContent>
      </Card>
    </div>
  );
}
