// js/claims.js

async function loadClaimsList() {
  const content = document.getElementById('content');
  content.innerHTML = '<h2>Claims Management</h2><div id="claimsList"><p>Loading pending claims...</p></div>';

  try {
    // Call the new Cloud Function instead of querying Firestore directly
    const getClaimsFn = functions.httpsCallable('adminGetClaims');
    const result = await getClaimsFn();
    const claims = result.data.claims || [];

    if (claims.length === 0) {
      document.getElementById('claimsList').innerHTML = '<div class="card"><p>No pending claims at the moment.</p></div>';
      return;
    }

    let html = '<div class="claims-grid">';
    
    for (const claim of claims) {
      let listingName = claim.listingName || 'Unknown Listing';
      let directoryName = claim.directoryId;
      
      try {
        const dirDoc = await db.collection('directories').doc(claim.directoryId).get();
        if (dirDoc.exists) {
          const dirData = dirDoc.data();
          directoryName = dirData.nicheDisplay + ' in ' + dirData.locationDisplay;
          const listing = (dirData.listings || []).find(l => l.id === claim.listingId || l.slug === claim.listingId);
          if (listing) listingName = listing.name;
        }
      } catch (e) {
        console.error("Error fetching directory context:", e);
      }

      html += `
        <div class="card" style="margin-bottom: 1rem; border-left: 4px solid #ffc107;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 1rem;">
            <div>
              <h3 style="margin: 0;">${listingName}</h3>
              <p style="color: #666; margin: 5px 0;">Directory: ${directoryName}</p>
              <p style="margin: 5px 0;"><strong>Claimed by:</strong> ${claim.ownerEmail}</p>
            </div>
            <div>
              <button class="btn-primary" onclick="approveClaim('${claim.id}', '${claim.directoryId}', '${claim.listingId}', '${claim.ownerUid}')">Approve</button>
              <button class="btn-secondary" onclick="rejectClaim('${claim.id}')" style="margin-top: 5px; background: #dc3545; color: white; border: none;">Reject</button>
            </div>
          </div>
        </div>
      `;
    }

    html += '</div>';
    document.getElementById('claimsList').innerHTML = html;

  } catch (error) {
    console.error("Error loading claims:", error);
    document.getElementById('claimsList').innerHTML = '<div class="card"><p style="color: red;">Error loading claims: ' + error.message + '</p></div>';
  }
}

async function approveClaim(claimId, directoryId, listingId, ownerUid) {
  if (!confirm("Approve this claim? The listing will be linked to their account.")) return;

  try {
    const approveFn = functions.httpsCallable('adminApproveClaim');
    await approveFn({ claimId, directoryId, listingId, ownerUid });
    
    alert("Claim approved successfully!");
    loadClaimsList(); 
  } catch (error) {
    console.error("Error approving claim:", error);
    alert("Failed to approve claim: " + error.message);
  }
}

async function rejectClaim(claimId) {
  if (!confirm("Reject this claim?")) return;
  try {
    // We'll use direct Firestore here since admin rules allow it, 
    // but you could also create an adminRejectClaim function.
    await db.collection('claims').doc(claimId).update({ status: 'rejected', rejectedAt: new Date().toISOString() });
    alert("Claim rejected.");
    loadClaimsList();
  } catch (error) {
    console.error("Error rejecting claim:", error);
    alert("Failed to reject claim: " + error.message);
  }
}