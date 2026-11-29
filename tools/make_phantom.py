"""Generates synthetic, fully de-identified CT phantom DICOM studies (no patient data)."""
import numpy as np, os, sys, zipfile, datetime
import pydicom
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, generate_uid, CTImageStorage

N=160; NZ=100; SP=2.5
def make_volume(seed, stenosis, shift):
    rng=np.random.default_rng(seed)
    z,y,x=np.meshgrid(np.arange(NZ),np.arange(N),np.arange(N),indexing='ij')
    X=(x-N/2)*SP; Y=(y-N/2)*SP; Z=(z-NZ/2)*SP
    vol=np.full((NZ,N,N),-1000.0)
    body=((X/150)**2+(Y/100)**2)<1
    vol[body]=40
    # subcutaneous fat ring
    inner=((X/138)**2+(Y/88)**2)<1
    vol[body&~inner]=-90
    # lungs (z-limited ellipsoids)
    for sx in (-1,1):
        lung=(((X-sx*65)/55)**2+((Y+5)/60)**2+(Z/(105+shift))**2)<1
        vol[lung&inner]=-820
    # spine: vertebral bodies with discs
    vb=(((X)/22)**2+((Y-62)/20)**2)<1
    disc=(np.floor((Z+250)/22)%2==0)
    vol[vb&inner]=np.where(disc[vb&inner],250,650)
    cyl=(((X)/8)**2+((Y-80)/8)**2)<1
    vol[cyl&inner]=550
    # ribs
    r=np.sqrt((X/132)**2+((Y+0)/84)**2)
    ribs=(r>0.93)&(r<1.0)&(np.floor((Z+250)/30)%2==0)&inner
    vol[ribs]=480
    # sternum
    st=((X/14)**2+((Y+84)/5)**2)<1
    vol[st&inner]=420
    # mediastinum heart blob
    heart=(((X+15)/50)**2+((Y+15)/40)**2+(Z/60)**2)<1
    vol[heart&inner]=45
    # tortuous contrast vessel (aorta/CTA-like), parameterised by z
    zz=np.arange(NZ); zm=(zz-NZ/2)*SP
    cx=10*np.sin(zm/45.0)+15; cy=15*np.cos(zm/60.0)+8
    rad=np.full(NZ,9.0)
    s0=NZ//2+8
    rad-= stenosis*np.exp(-((zz-s0)/6.0)**2)*8.0   # stenosis
    for k in range(NZ):
        m=((X[k]-cx[k])**2+(Y[k]-cy[k])**2)<rad[k]**2
        vol[k][m]=320
    # small branch vessel
    for k in range(NZ):
        m=((X[k]-(cx[k]+45))**2+(Y[k]-(cy[k]+10))**2)<4.5**2
        vol[k][m&(zz[k]>20)]=290
    # smooth + noise
    from scipy.ndimage import gaussian_filter
    vol=gaussian_filter(vol,0.7)
    vol+=rng.normal(0,6,vol.shape)
    return vol.clip(-1024,3071), (cx,cy,rad)

def write_series(outdir, vol, patient, study_uid, series_uid, series_no, desc, study_date, step=1, thick=SP, kernel='B30f'):
    os.makedirs(outdir,exist_ok=True)
    for_uid=generate_uid(entropy_srcs=[study_uid,'FOR'])
    idx=list(range(0,NZ,step))
    for n,k in enumerate(idx):
        meta=FileMetaDataset(); meta.MediaStorageSOPClassUID=CTImageStorage
        sop=generate_uid(entropy_srcs=[series_uid,str(k)])
        meta.MediaStorageSOPInstanceUID=sop; meta.TransferSyntaxUID=ExplicitVRLittleEndian
        meta.ImplementationClassUID=generate_uid()
        ds=Dataset(); ds.file_meta=meta
        ds.is_little_endian=True; ds.is_implicit_VR=False
        ds.SOPClassUID=CTImageStorage; ds.SOPInstanceUID=sop
        ds.PatientName=patient['name']; ds.PatientID=patient['id']; ds.PatientBirthDate=patient['dob']; ds.PatientSex=patient['sex']
        ds.StudyDate=study_date; ds.StudyTime='101500'; ds.SeriesDate=study_date; ds.SeriesTime='101800'
        ds.AccessionNumber='SYN'+patient['id'][-4:]; ds.Modality='CT'; ds.Manufacturer='RadView Synthetic'
        ds.StudyDescription=patient['study_desc']; ds.SeriesDescription=desc; ds.ReferringPhysicianName='ANON'
        ds.StudyInstanceUID=study_uid; ds.SeriesInstanceUID=series_uid; ds.StudyID='1'
        ds.SeriesNumber=series_no; ds.InstanceNumber=n+1; ds.FrameOfReferenceUID=for_uid
        ds.BodyPartExamined='CHEST'; ds.KVP='120'; ds.ConvolutionKernel=kernel
        ds.SliceThickness=thick; ds.SpacingBetweenSlices=thick
        z=-250+k*SP+ (SP/2)
        ds.ImagePositionPatient=[-N*SP/2,-N*SP/2,round(z,3)]
        ds.ImageOrientationPatient=[1,0,0,0,1,0]
        ds.SliceLocation=round(z,3)
        ds.PixelSpacing=[SP,SP]
        ds.SamplesPerPixel=1; ds.PhotometricInterpretation='MONOCHROME2'
        ds.Rows=N; ds.Columns=N; ds.BitsAllocated=16; ds.BitsStored=16; ds.HighBit=15; ds.PixelRepresentation=1
        ds.RescaleIntercept=0; ds.RescaleSlope=1
        ds.WindowCenter=40; ds.WindowWidth=400
        ds.PixelData=vol[k].astype('<i2').tobytes()
        ds['PixelData'].VR='OW'
        ds.save_as(os.path.join(outdir,f'IM{n+1:04d}.dcm'),enforce_file_format=True)

def main(out):
    studies=[
     dict(name='PHANTOM^CTA^ONE',id='SYN-0001',dob='19700101',sex='M',study_desc='CT Chest Angio (synthetic)',date='20261105',seed=1,sten=0.55,shift=0),
     dict(name='PHANTOM^CTA^ONE',id='SYN-0001',dob='19700101',sex='M',study_desc='CT Chest Angio prior (synthetic)',date='20250310',seed=2,sten=0.25,shift=0),
     dict(name='PHANTOM^THORAX^TWO',id='SYN-0002',dob='19851212',sex='F',study_desc='CT Thorax (synthetic)',date='20260822',seed=3,sten=0.0,shift=-10),
    ]
    for i,s in enumerate(studies):
        vol,_=make_volume(s['seed'],s['sten'],s['shift'])
        su=generate_uid(entropy_srcs=['radview',str(i)])
        p=dict(name=s['name'],id=s['id'],dob=s['dob'],sex=s['sex'],study_desc=s['study_desc'])
        d=os.path.join(out,f'study{i+1}')
        write_series(d+'/s1',vol,p,su,generate_uid(entropy_srcs=[su,'1']),1,'Axial 2.5 B30f',s['date'])
        if i!=1:
            write_series(d+'/s2',vol,p,su,generate_uid(entropy_srcs=[su,'2']),2,'Axial 5.0 Thick',s['date'],step=2,thick=5.0,kernel='B60f')
main(sys.argv[1])
