import { useState, useEffect, useCallback } from 'react';
import { adminService } from '../../services/appService';
import { CheckCircle, XCircle, Clock, Eye, FileText, Lock, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import BackButton from '../../components/common/BackButton';
import { useToast } from '../../context/ToastContext';

export default function AdminVerification() {
  const { user } = useAuth();
  const { navigate } = useRouter();
  const { addToast } = useToast();
  const [activeTab, setActiveTab] = useState('pending');
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectionModal, setShowRejectionModal] = useState(false);
  const [showFreezeModal, setShowFreezeModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [verificationRequests, setVerificationRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

    const mapKYCDocuments = (kycDocs) => {
    const docs = [];
    if (kycDocs.governmentId?.url) docs.push({ name: 'Government ID', icon: '🆔', status: 'verified', url: kycDocs.governmentId.url });
    if (kycDocs.profilePhoto?.url) docs.push({ name: 'Profile Photo', icon: '📷', status: 'verified', url: kycDocs.profilePhoto.url });
    if (kycDocs.addressProof?.url) docs.push({ name: 'Address Proof', icon: '🏠', status: 'verified', url: kycDocs.addressProof.url });
    if (kycDocs.landOwnership?.url) docs.push({ name: 'Land Ownership', icon: '🌾', status: 'verified', url: kycDocs.landOwnership.url });
    if (kycDocs.farmRegistration?.url) docs.push({ name: 'Farm Registration', icon: '📋', status: 'verified', url: kycDocs.farmRegistration.url });
    if (kycDocs.businessRegistration?.url) docs.push({ name: 'Business Registration', icon: '🏢', status: 'verified', url: kycDocs.businessRegistration.url });
    if (kycDocs.bankDetails?.url) docs.push({ name: 'Bank Details', icon: '🏦', status: 'verified', url: kycDocs.bankDetails.url });
    if (kycDocs.taxId?.url) docs.push({ name: 'Tax ID', icon: '🧾', status: 'verified', url: kycDocs.taxId.url });
    if (kycDocs.bankAccount?.url) docs.push({ name: 'Bank Account', icon: '💳', status: 'verified', url: kycDocs.bankAccount.url });
    if (kycDocs.landSurvey?.url) docs.push({ name: 'Land Survey', icon: '🗺️', status: 'verified', url: kycDocs.landSurvey.url });
    return docs;
  };

  const fetchVerificationRequests = useCallback(async () => {
    try {
      setLoading(true);
      
      const [pendingFarmers, pendingBuyers, rejectedFarmers, rejectedBuyers, verifiedFarmers, verifiedBuyers] = await Promise.all([
        adminService.getPendingKYC({ role: 'farmer' }),
        adminService.getPendingKYC({ role: 'buyer' }),
        adminService.getRejectedKYC({ role: 'farmer' }),
        adminService.getRejectedKYC({ role: 'buyer' }),
        adminService.getApprovedFarmers(),
        adminService.getApprovedBuyers()
      ]);
      
      const mapUser = (u, status, extra = {}) => ({
        ...u,
        id: u._id || u.id,
        name: u.name || `${u.firstName || ''} ${u.lastName || ''}`.trim(),
        email: u.email || '',
        type: u.role || 'farmer',
        status,
        submittedDate: u.kycSubmittedAt ? new Date(u.kycSubmittedAt).toLocaleDateString() : 'N/A',
        documents: mapKYCDocuments(u.kycDocuments || {}),
        userId: u._id || u.id,
        accountStatus: u.status || 'active',
        ...extra
      });
      
      const pendingFarmersList = (pendingFarmers.data?.data || pendingFarmers.data || []);
      const pendingBuyersList = (pendingBuyers.data?.data || pendingBuyers.data || []);
      const rejectedFarmersList = (rejectedFarmers.data?.data || rejectedFarmers.data || []);
      const rejectedBuyersList = (rejectedBuyers.data?.data || rejectedBuyers.data || []);
      
      const pendingUsers = [
        ...pendingFarmersList.map(u => mapUser(u, 'pending')),
        ...pendingBuyersList.map(u => mapUser(u, 'pending'))
      ];
      const rejectedUsers = [
        ...rejectedFarmersList.map(u => mapUser(u, 'rejected', { rejectionReason: u.kycRejectionReason || 'No reason provided' })),
        ...rejectedBuyersList.map(u => mapUser(u, 'rejected', { rejectionReason: u.kycRejectionReason || 'No reason provided' }))
      ];
      const verifiedFarmersList = (verifiedFarmers.data?.data || verifiedFarmers.data || []);
      const verifiedBuyersList = (verifiedBuyers.data?.data || verifiedBuyers.data || []);
      const verifiedUsers = [
        ...verifiedFarmersList.map(u => mapUser(u, 'verified')),
        ...verifiedBuyersList.map(u => mapUser(u, 'verified'))
      ];
      
      setVerificationRequests([...pendingUsers, ...rejectedUsers, ...verifiedUsers]);
    } catch (error) {
      console.error('Failed to fetch verification requests:', error);
      setVerificationRequests([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    
    fetchVerificationRequests();
  }, [fetchVerificationRequests]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 pt-28 pb-12">
        <Card className="w-full max-w-md">
          <div className="p-8 text-center">
            <p className="text-gray-600 mb-4">Access Denied: Only admins can access this page</p>
            <Button onClick={() => navigate('/')} variant="primary">
              Go To Home
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const handleApprove = async () => {
    if (!selectedRequest) return;
    try {
      await adminService.approveUserKYC(selectedRequest.userId || selectedRequest._id, {});
      if (selectedRequest.userId || selectedRequest._id) {
        localStorage.setItem(`showCongratulation_${selectedRequest.userId || selectedRequest._id}`, 'true');
      }
      setVerificationRequests(prev =>
        prev.map(req =>
          (req.id === selectedRequest.id || req._id === selectedRequest._id)
            ? { ...req, status: 'verified', verifiedDate: new Date().toLocaleDateString(), accountStatus: 'active' }
            : req
        )
      );
      setSelectedRequest(null);
      addToast('Verification approved successfully!', 'success');
    } catch (error) {
      console.error('Failed to approve verification:', error);
      addToast('Failed to approve verification: ' + (error.response?.data?.message || error.message), 'error');
    }
  };

  const handleFreeze = async () => {
    if (!selectedRequest) {
      addToast('Please select a user first', 'warning');
      return;
    }
    try {
      await adminService.toggleUserStatus(selectedRequest.userId || selectedRequest._id, 'suspended', 'Account frozen by admin');
      setVerificationRequests(prev =>
        prev.map(req =>
          (req.id === selectedRequest.id || req._id === selectedRequest._id)
            ? { ...req, accountStatus: 'frozen' }
            : req
        )
      );
      setShowFreezeModal(false);
      addToast(`Account for ${selectedRequest.name} has been frozen.`, 'success');
    } catch (error) {
      console.error('Failed to freeze account:', error);
      addToast('Failed to freeze account: ' + (error.response?.data?.message || error.message), 'error');
    }
  };

  const handleDelete = async () => {
    if (!selectedRequest) {
      addToast('Please select a user first', 'warning');
      return;
    }
    try {
      await adminService.deleteUser(selectedRequest.userId || selectedRequest._id, 'Deleted by admin from verification panel');
      setVerificationRequests(prev =>
        prev.filter(req => req.id !== selectedRequest.id && req._id !== selectedRequest._id)
      );
      setShowDeleteModal(false);
      setSelectedRequest(null);
      addToast(`Account for ${selectedRequest.name} has been deleted along with all associated data.`, 'success');
    } catch (error) {
      console.error('Failed to delete account:', error);
      addToast('Failed to delete account: ' + (error.response?.data?.message || error.message), 'error');
    }
  };

  const handleReject = async () => {
    if (!selectedRequest || !rejectionReason.trim()) {
      addToast('Please provide a rejection reason', 'warning');
      return;
    }
    try {
      await adminService.rejectUserKYC(selectedRequest.userId || selectedRequest._id, { reason: rejectionReason });
      setVerificationRequests(prev =>
        prev.map(req =>
          (req.id === selectedRequest.id || req._id === selectedRequest._id)
            ? { ...req, status: 'rejected', rejectionReason: rejectionReason }
            : req
        )
      );
      setSelectedRequest(null);
      setRejectionReason('');
      setShowRejectionModal(false);
      addToast('Verification rejected successfully!', 'success');
    } catch (error) {
      console.error('Failed to reject verification:', error);
      addToast('Failed to reject verification: ' + (error.response?.data?.message || error.message), 'error');
    }
  };

  const filteredRequests = verificationRequests.filter(req => req.status === activeTab);

  const stats = [
    { label: 'Total Requests', value: verificationRequests.length, color: 'text-blue-600' },
    { label: 'Pending', value: verificationRequests.filter(r => r.status === 'pending').length, color: 'text-orange-600' },
    { label: 'Verified', value: verificationRequests.filter(r => r.status === 'verified').length, color: 'text-green-600' },
    { label: 'Rejected', value: verificationRequests.filter(r => r.status === 'rejected').length, color: 'text-red-600' },
  ];

  return (
    <div className="min-h-screen bg-gray-50 px-4 pt-28 pb-12">
      <div className="max-w-7xl mx-auto">
        {}
        <div className="mb-6">
          <BackButton label="Back to Admin Dashboard" />
        </div>

        {}
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">Verification Dashboard</h1>
          <p className="text-gray-600">Review and verify farmer and buyer documents</p>
        </div>

        {}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {stats.map((stat, i) => (
            <Card key={i}>
              <div className="p-6">
                <p className="text-gray-600 text-sm mb-2">{stat.label}</p>
                <p className={`text-4xl font-bold ${stat.color}`}>{stat.value}</p>
              </div>
            </Card>
          ))}
        </div>

        {}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {}
          <div className="lg:col-span-1 space-y-4">
            {}
            <div className="flex flex-wrap gap-2 mb-4">
              {['pending', 'verified', 'rejected'].map(tab => (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab);
                    setSelectedRequest(null);
                  }}
                  className={`px-4 py-2 rounded-lg font-semibold transition capitalize ${
                    activeTab === tab
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  {tab === 'pending' && `Pending (${verificationRequests.filter(r => r.status === 'pending').length})`}
                  {tab === 'verified' && `Verified (${verificationRequests.filter(r => r.status === 'verified').length})`}
                  {tab === 'rejected' && `Rejected (${verificationRequests.filter(r => r.status === 'rejected').length})`}
                </button>
              ))}
            </div>

            {}
            <div className="space-y-3">
              {loading ? (
                <Card>
                  <div className="p-8 text-center text-gray-500 flex flex-col items-center justify-center">
                    <div className="w-8 h-8 rounded-full border-4 border-gray-200 border-t-green-600 animate-spin mb-3"></div>
                    <p>Loading verification requests...</p>
                  </div>
                </Card>
              ) : (
                <>
                  {filteredRequests.map(req => (
                <Card
                  key={req.id}
                  hover
                  className={`cursor-pointer transition ${
                    selectedRequest?.id === req.id ? 'ring-2 ring-green-600' : ''
                  }`}
                  onClick={() => setSelectedRequest(req)}
                >
                  <div className="p-4">
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <h3 className="font-bold text-gray-900">{req.name}</h3>
                        <p className="text-xs text-gray-500">{req.email}</p>
                      </div>
                      {req.status === 'pending' && <Clock className="w-5 h-5 text-orange-600" />}
                      {req.status === 'verified' && <CheckCircle className="w-5 h-5 text-green-600" />}
                      {req.status === 'rejected' && <XCircle className="w-5 h-5 text-red-600" />}
                    </div>
                    <div className="flex items-center justify-between">
                      <Badge
                        label={req.type}
                        variant={req.type === 'farmer' ? 'primary' : 'secondary'}
                        size="sm"
                      />
                      <span className="text-xs text-gray-500">{req.submittedDate}</span>
                    </div>
                  </div>
                </Card>
              ))}
              {filteredRequests.length === 0 && (
                <Card>
                  <div className="p-8 text-center text-gray-500">
                    <p>No {activeTab} requests</p>
                  </div>
                </Card>
              )}
                </>
              )}
            </div>
          </div>

          {}
          <div className="lg:col-span-2">
            {selectedRequest ? (
              <Card>
                <div className="p-6">
                  {}
                  <div className="flex items-start justify-between mb-6 pb-6 border-b border-gray-200">
                    <div>
                      <h2 className="text-2xl font-bold text-gray-900 mb-1">{selectedRequest.name}</h2>
                      <p className="text-gray-600">{selectedRequest.email}</p>
                      <div className="flex gap-3 mt-3">
                        <Badge
                          label={selectedRequest.type.toUpperCase()}
                          variant={selectedRequest.type === 'farmer' ? 'primary' : 'secondary'}
                        />
                        <Badge
                          label={selectedRequest.status.toUpperCase()}
                          variant={
                            selectedRequest.status === 'verified'
                              ? 'success'
                              : selectedRequest.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6 pb-6 border-b border-gray-200">
                    <div>
                      <p className="text-sm text-gray-600">Submitted Date</p>
                      <p className="font-semibold text-gray-900">{selectedRequest.submittedDate}</p>
                    </div>
                    {selectedRequest.verifiedDate && (
                      <div>
                        <p className="text-sm text-gray-600">Verified Date</p>
                        <p className="font-semibold text-gray-900">{selectedRequest.verifiedDate}</p>
                      </div>
                    )}
                    {selectedRequest.rejectionReason && (
                      <div className="col-span-2 bg-red-50 p-4 rounded-lg">
                        <p className="text-sm text-gray-600">Rejection Reason</p>
                        <p className="font-semibold text-red-600">{selectedRequest.rejectionReason}</p>
                      </div>
                    )}
                  </div>

                  {}
                  <div className="mb-6">
                    <h3 className="font-bold text-gray-900 mb-4">Submitted Documents</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {selectedRequest.documents.map((doc, idx) => (
                        <div
                          key={idx}
                          className={`p-4 rounded-lg border flex items-start gap-3 ${
                            doc.status === 'verified'
                              ? 'border-green-200 bg-green-50'
                              : doc.status === 'rejected'
                              ? 'border-red-200 bg-red-50'
                              : 'border-gray-200 bg-gray-50'
                          }`}
                        >
                          <span className="text-2xl">{doc.icon}</span>
                          <div className="flex-1">
                            <p className="font-semibold text-gray-900 text-sm">{doc.name}</p>
                            <div className="flex items-center gap-2 mt-2">
                              <Badge
                                label={doc.status}
                                variant={
                                  doc.status === 'verified'
                                    ? 'success'
                                    : doc.status === 'rejected'
                                    ? 'danger'
                                    : 'warning'
                                }
                                size="sm"
                              />
                              <button className="text-blue-600 hover:text-blue-700 text-xs">
                                <Eye size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {}
                  {selectedRequest.status === 'pending' && (
                    <div className="flex gap-3 pt-6 border-t border-gray-200">
                      <Button
                        onClick={handleApprove}
                        variant="primary"
                        className="flex items-center gap-2 flex-1"
                      >
                        <CheckCircle size={18} /> Approve Verification
                      </Button>
                      <Button
                        onClick={() => setShowRejectionModal(true)}
                        variant="danger"
                        className="flex items-center gap-2 flex-1"
                      >
                        <XCircle size={18} /> Reject
                      </Button>
                    </div>
                  )}

                  {selectedRequest.status === 'verified' && (
                    <div className="flex gap-3 pt-6 border-t border-gray-200">
                      <Button
                        onClick={() => setShowFreezeModal(true)}
                        variant="secondary"
                        className="flex items-center gap-2 flex-1"
                      >
                        <Lock size={18} /> Freeze Account
                      </Button>
                      <Button
                        onClick={() => setShowDeleteModal(true)}
                        variant="danger"
                        className="flex items-center gap-2 flex-1"
                      >
                        <Trash2 size={18} /> Delete Account
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ) : (
              <Card>
                <div className="p-12 text-center text-gray-500">
                  <FileText size={48} className="mx-auto mb-4 opacity-20" />
                  <p>Select a request to review details</p>
                </div>
              </Card>
            )}
          </div>
        </div>

        {}
        {showRejectionModal && selectedRequest && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <Card className="w-full max-w-md">
              <div className="p-6">
                <h2 className="text-xl font-bold text-gray-900 mb-4">Reject Verification</h2>
                <p className="text-gray-600 mb-4">
                  Provide a reason for rejecting {selectedRequest.name}'s verification request
                </p>
                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Reason for rejection..."
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 mb-4"
                  rows={4}
                />
                <div className="flex gap-3">
                  <Button
                    onClick={() => {
                      setShowRejectionModal(false);
                      setRejectionReason('');
                    }}
                    variant="secondary"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button onClick={handleReject} variant="danger" className="flex-1">
                    Reject
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* Freeze Modal */}
        {showFreezeModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <Card className="max-w-md w-full">
              <div className="p-6">
                <h3 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <Lock size={20} /> Freeze Account
                </h3>
                <p className="text-gray-600 mb-6">
                  Are you sure you want to freeze the account for <strong>{selectedRequest?.name}</strong>? They will not be able to access the platform until unfrozen.
                </p>
                <div className="flex gap-3">
                  <Button
                    onClick={() => setShowFreezeModal(false)}
                    variant="secondary"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button onClick={handleFreeze} variant="warning" className="flex-1">
                    Freeze Account
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* Delete Modal */}
        {showDeleteModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <Card className="max-w-md w-full">
              <div className="p-6">
                <h3 className="text-xl font-bold mb-3 flex items-center gap-2 text-red-600">
                  <Trash2 size={20} /> Delete Account
                </h3>
                <p className="text-gray-600 mb-4">
                  Are you sure you want to permanently delete the account for <strong>{selectedRequest?.name}</strong>?
                </p>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
                  <p className="text-sm text-red-700">
                    <strong>Warning:</strong> This action is irreversible. All account data, including documents and transaction history, will be permanently deleted.
                  </p>
                </div>
                <div className="flex gap-3">
                  <Button
                    onClick={() => setShowDeleteModal(false)}
                    variant="secondary"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button onClick={handleDelete} variant="danger" className="flex-1">
                    Delete Permanently
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
