using CareerStudio.Modules.Inbox.ExternalServices;

namespace CareerStudio.UnitTests.Inbox;

public class GmailQueryTests
{
    [Fact]
    public void Off_the_query_is_the_one_used_before_the_switch_existed()
        => Assert.Equal("in:inbox after:1700000000 -category:promotions -category:social -from:me", GoogleGmailClient.Query(1700000000, false));

    [Fact]
    public void On_the_second_query_is_promotions_only()
    {
        var q = GoogleGmailClient.Query(1700000000, true);
        Assert.Equal("in:inbox category:promotions after:1700000000 -from:me", q);
        Assert.DoesNotContain("category:social", q);
    }

    [Fact]
    public void Social_is_never_asked_for()
    {
        Assert.DoesNotContain("category:social", GoogleGmailClient.Query(1, true));
        Assert.Contains("-category:social", GoogleGmailClient.Query(1, false));
    }
}
